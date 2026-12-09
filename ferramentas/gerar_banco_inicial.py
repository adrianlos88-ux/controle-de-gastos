"""Gera o Excel inicial do banco de dados do app a partir da planilha antiga (Controle_Gastos.xlsx).

Uso:  python ferramentas/gerar_banco_inicial.py <Controle_Gastos.xlsx> <saida.xlsx>

O arquivo gerado é enviado ao Google Drive e aberto como Planilha Google; depois cola-se o porteiro e roda
"Configurar". As abas seguem exatamente o esquema do porteiro (lido de porteiro/src/01_constantes.js), então:
  • Lançamentos e Itens trazem o histórico com as mesmas regras do importador do porteiro (remapeamento de categorias,
    formas/origens/grupos válidos, marca "Conferir" quando algo não bate);
  • Holerites traz os holerites completos da aba Renda (aba restrita: só quem tem "Holerites completos: ver");
  • "Resumo Mensal" (primeira aba) só com fórmulas: últimos 13 meses por categoria, para usar a planilha mesmo sem o app;
  • "Melhorias" vem vazia (ideias anotadas no app);
  • "Entrada de Despesas" vem vazia, para digitar despesas no PC (o porteiro move cada linha válida para Lançamentos);
  • ID, Versão, Seq e Assinatura ficam em branco: o porteiro preenche na primeira sincronização.
Abas de sistema (Pessoas, _Sessões, _Convites, Registro, _Config) são criadas pelo "Configurar".
Nada é inventado: valores e textos vêm da planilha antiga; o que não existe lá fica em branco.
"""
import datetime as dt
import json
import re
import sys
from pathlib import Path

import openpyxl
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

RAIZ = Path(__file__).resolve().parent.parent


# ───────────── esquema lido do próprio código (uma fonte da verdade) ─────────────
def js_lista(texto):
    """Converte uma lista JS simples (aspas simples, true/false) em Python."""
    t = re.sub(r"'((?:[^'\\]|\\.)*)'", lambda m: json.dumps(m.group(1)), texto)
    t = re.sub(r"\btrue\b", "true", t)
    t = re.sub(r",\s*([\]}])", r"\1", t)
    return json.loads(t)


def ler_esquema():
    src = (RAIZ / "porteiro" / "src" / "01_constantes.js").read_text(encoding="utf-8")
    abas = {}
    for m in re.finditer(r"^\s{2}(\w+): \{ nome: '([^']+)'(.*?)colunas: (\[.*?\]\]|null) \}", src, re.S | re.M):
        chave, nome, colunas = m.group(1), m.group(2), m.group(4)
        abas[chave] = {"nome": nome, "colunas": None if colunas == "null" else js_lista(colunas)}
    comum = (RAIZ / "comum" / "comum.js").read_text(encoding="utf-8")

    def lista(nome):
        return js_lista(re.search(r"var " + nome + r" = (\[.*?\]);", comum, re.S).group(1))

    tax_src = re.search(r"var TAXONOMIA_PADRAO = (\[.*?\n  \]);", comum, re.S).group(1)
    tax = js_lista(tax_src)
    conf = (RAIZ / "porteiro" / "src" / "10_configurar.js").read_text(encoding="utf-8")
    remap = {}
    for a, b, c in re.findall(r"'([^'|]+\|[^']+)': \['([^']+)', '([^']+)'\]", re.search(r"var REMAPEAR = \{(.*?)\};", conf, re.S).group(1)):
        remap[a] = (b, c)
    return abas, lista("GRUPOS"), lista("FORMAS"), lista("ORIGENS"), tax, remap


# ───────────── regras do importador do porteiro (mesmo comportamento) ─────────────
CTRL = re.compile(r"[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]")


def limitar(s, n):
    s = CTRL.sub("", "" if s is None else str(s)).strip()
    return s[:n]


def parse_valor(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    s = re.sub(r"R\$|\s", "", "" if v is None else str(v))
    if not s:
        return None
    neg = False
    if s.endswith("-"):
        neg, s = True, s[:-1]
    if s.startswith("-"):
        neg, s = (not neg), s[1:]
    if re.fullmatch(r"\d{1,3}(\.\d{3})*(,\d+)?", s) or re.fullmatch(r"\d+,\d+", s):
        s = s.replace(".", "").replace(",", ".")
    elif not re.fullmatch(r"\d+(\.\d+)?", s):
        return None
    n = float(s)
    return -n if neg else n


def data_de(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", str(v or "").strip())
    if m:
        try:
            return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        except ValueError:
            return None
    return None


def linhas_por_cabecalho(ws, linha_cab=1):
    cab = [str(c.value).strip() if c.value is not None else "" for c in ws[linha_cab]]
    out = []
    for r in ws.iter_rows(min_row=linha_cab + 1, values_only=True):
        if not any(x not in (None, "") for x in r):
            continue
        out.append({cab[i]: r[i] for i in range(min(len(cab), len(r))) if cab[i]})
    return out


def arred(n):
    return round((n or 0) + 0.0, 2)


def main(origem, saida):
    abas, GRUPOS, FORMAS, ORIGENS, TAX, REMAP = ler_esquema()
    wb_o = openpyxl.load_workbook(origem, data_only=True)

    # taxonomia padrão + combinações novas encontradas (como o importador faz)
    tax = []
    for c in TAX:
        fora = len(c) > 2 and c[2] is True
        for s in c[1]:
            tax.append({"categoria": c[0], "subcategoria": s, "mostrar": not fora, "foraTotais": fora, "ordem": len(tax) + 1})
    tax_idx = {t["categoria"] + "|" + t["subcategoria"] for t in tax}

    def cat_sub(cat, sub):
        cat, sub = limitar(cat, 60), limitar(sub, 60)
        if cat + "|" + sub in REMAP:
            cat, sub = REMAP[cat + "|" + sub]
        if cat and sub and cat + "|" + sub not in tax_idx:
            tax.append({"categoria": cat, "subcategoria": sub, "mostrar": True, "foraTotais": False, "ordem": len(tax) + 1})
            tax_idx.add(cat + "|" + sub)
        return cat, sub

    # Lançamentos
    lancs = []
    for r in linhas_por_cabecalho(wb_o["Lançamentos"]):
        cat, sub = cat_sub(r.get("Categoria"), r.get("Subcategoria"))
        data = data_de(r.get("Data"))
        valor = parse_valor(r.get("Valor (R$)"))
        grupo = r.get("Grupo") if r.get("Grupo") in GRUPOS else "Essencial"
        lancs.append({
            "data": data, "descricao": limitar(r.get("Descrição"), 200), "grupo": grupo, "categoria": cat, "subcategoria": sub,
            "forma": r.get("Forma de Pagamento") if r.get("Forma de Pagamento") in FORMAS else "Outro",
            "origem": r.get("Origem") if r.get("Origem") in ORIGENS else "Planilha",
            "valor": arred(valor) if valor is not None else None, "observacoes": limitar(r.get("Observações"), 1000),
            "estabelecimento": "", "documento": "",
            "conferir": data is None or valor is None or grupo != r.get("Grupo"),
        })

    # Itens (histórico de preços)
    itens = []
    for r in linhas_por_cabecalho(wb_o["Historico_Precos_Produto"]):
        produto = limitar(r.get("Produto"), 80)
        if not produto:
            continue
        obs = " | ".join(x for x in [limitar(r.get("Origem/Ref"), 500), limitar(r.get("Observações"), 500)] if x)
        itens.append({
            "data": data_de(r.get("Data")), "produto": produto, "descricao": limitar(r.get("Descrição Específica"), 160),
            "categoria": limitar(r.get("Categoria"), 60), "estabelecimento": limitar(r.get("Estabelecimento"), 120),
            "quantidade": parse_valor(r.get("Quantidade")), "valorUnitario": parse_valor(r.get("Valor Unitário (R$)")),
            "valorTotal": parse_valor(r.get("Valor Total (R$)")), "lancamento": "", "observacoes": limitar(obs, 500),
            "marca": limitar(r.get("Marca"), 60), "unidade": limitar(r.get("Unidade/Volume"), 30),
            "valorPadrao": parse_valor(r.get("Valor por Unidade Padrão (R$)")), "unidadePadrao": limitar(r.get("Unidade Padrão"), 10), "grupo": "",
        })

    # Holerites (aba Renda, seção "Renda — Holerites")
    ws_r = wb_o["Renda"]
    lin_cab = next(i for i, r in enumerate(ws_r.iter_rows(values_only=True), 1) if r and r[0] == "Data Crédito")
    cab_r = [str(c.value).strip() if c.value is not None else "" for c in ws_r[lin_cab]]
    # colunas da aba Renda que não têm campo próprio no app viram colunas extras (lidas do cabeçalho, nada fixo no código)
    PROPRIAS = {"Data Crédito", "Competência / Tipo", "Total Proventos (Bruto)", "Total Descontos", "IRRF", "INSS", "Líquido Recebido", "Observações"}
    EXTRAS = [c for c in cab_r if c and c not in PROPRIAS]
    NO_DETALHE = [c for c in EXTRAS if not re.match(r"(?i)sal[áa]rio l[íi]quido", c)]  # o líquido "só impostos" não é desconto
    holerites = []
    for r in ws_r.iter_rows(min_row=lin_cab + 1, values_only=True):
        o = {cab_r[i]: r[i] for i in range(len(cab_r)) if cab_r[i]}
        if not isinstance(o.get("Data Crédito"), (dt.datetime, dt.date)):
            break  # linha TOTAL encerra a seção
        texto = limitar(o.get("Competência / Tipo"), 120)
        tipo = ("13º salário" if re.search(r"13º Sal", texto) else "PLR" if texto.startswith("PLR")
                else "Férias" if re.search(r"F[ée]rias", texto) and not texto.startswith("Salário") else "Mensal")
        comp = texto.split(" - ", 1)[1] if " - " in texto else texto
        num = lambda k: parse_valor(o.get(k)) if o.get(k) not in (None, "") else None
        br = lambda x: f"{x:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
        detalhe = "; ".join(k + ": " + br(num(k)) for k in NO_DETALHE if num(k))
        holerites.append({
            "dataCredito": data_de(o["Data Crédito"]), "competencia": comp, "tipo": tipo,
            "proventos": num("Total Proventos (Bruto)"), "descontos": num("Total Descontos"), "irrf": num("IRRF"), "inss": num("INSS"),
            "liquido": num("Líquido Recebido"), "detalhe": limitar(texto + (" — " + detalhe if detalhe else ""), 1000),
            "observacoes": limitar(o.get("Observações"), 1000), "_extras": [num(k) for k in EXTRAS],
        })

    # ───────────── grava o Excel ─────────────
    FMT = {"t": "@", "n": "#,##0.00", "i": "0", "d": "dd/mm/yyyy", "dh": "@", "b": "@"}
    negrito = Font(bold=True)
    fundo_cab = PatternFill("solid", fgColor="E8EEF3")
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    def escrever(chave, registros, extras_cab=None, largura=None):
        defn = abas[chave]
        cols = defn["colunas"]
        ws = wb.create_sheet(defn["nome"])
        cab = [c[1] for c in cols] + (extras_cab or [])
        ws.append(cab)
        for j, _ in enumerate(cab, 1):
            ws.cell(1, j).font = negrito
            ws.cell(1, j).fill = fundo_cab
        for i, reg in enumerate(registros, 2):
            for j, c in enumerate(cols, 1):
                v = reg.get(c[0], "")
                if c[2] == "b":
                    v = "sim" if v else ""
                if v is None:
                    v = ""
                cel = ws.cell(i, j, v)
                if isinstance(v, str) and v[:1] in ("=", "+", "-", "@"):
                    cel.data_type = "s"  # nunca vira fórmula
                cel.number_format = FMT[c[2]]
            for k, v in enumerate(reg.get("_extras", []), len(cols) + 1):
                ws.cell(i, k, "" if v is None else v).number_format = "#,##0.00"
        ws.freeze_panes = "A2"
        for j, _ in enumerate(cab, 1):
            ws.column_dimensions[get_column_letter(j)].width = (largura or {}).get(cab[j - 1], 14)
        return ws

    larg_l = {"Data": 11, "Descrição": 44, "Grupo": 13, "Categoria": 14, "Subcategoria": 22, "Forma de Pagamento": 16, "Origem": 15,
              "Valor (R$)": 12, "Observações": 50, "Estabelecimento": 22}
    escrever("lancamentos", lancs, largura=larg_l)

    ws_e = escrever("entrada", [], largura={"Data": 11, "Descrição": 40, "Valor (R$)": 12, "Categoria": 16, "Subcategoria": 22,
                                           "Tipo (Essencial/Não essencial)": 18, "Forma de Pagamento": 18, "Estabelecimento": 24,
                                           "Observações": 36, "Situação (preenchida pelo app)": 40})
    ws_e["A1"].comment = Comment("Digite aqui despesas feitas no PC (uma por linha). Na próxima sincronização (ou no menu "
                                 "Controle de gastos → Lançar o que está em \"Entrada de Despesas\") cada linha válida vai para "
                                 "Lançamentos e some daqui. Se faltar algo, o motivo aparece em \"Situação\".", "Controle de gastos")
    cats = []
    for t in tax:
        if t["categoria"] not in cats:
            cats.append(t["categoria"])

    def validacao(ws, letra, valores):
        lista = '"' + ",".join(valores) + '"'
        if len(lista) > 255:
            return
        dv = DataValidation(type="list", formula1=lista, allow_blank=True, showErrorMessage=False)
        ws.add_data_validation(dv)
        dv.add(f"{letra}2:{letra}1000")

    cab_e = [c[1] for c in abas["entrada"]["colunas"]]
    validacao(ws_e, get_column_letter(cab_e.index("Categoria") + 1), cats)
    validacao(ws_e, get_column_letter(cab_e.index("Tipo (Essencial/Não essencial)") + 1), GRUPOS)
    validacao(ws_e, get_column_letter(cab_e.index("Forma de Pagamento") + 1), FORMAS)
    for i in range(2, 201):
        for j, c in enumerate(abas["entrada"]["colunas"], 1):
            ws_e.cell(i, j).number_format = FMT[c[2]]

    escrever("holerites", holerites, extras_cab=EXTRAS,
             largura={"Data do crédito": 13, "Competência": 26, "Tipo": 12, "Detalhe": 60, "Observações": 60})
    escrever("itens", itens, largura={"Produto": 22, "Descrição Específica": 36, "Estabelecimento": 34, "Observações": 34})
    for k in ["estabelecimentos", "regras", "metas", "compras", "ajustes", "documentos"]:
        escrever(k, [])
    ws_m = escrever("melhorias", [], largura={"Melhoria": 60, "Onde no app": 16, "Status": 12, "Resposta": 40})
    ws_m["A1"].comment = Comment("Ideias de melhoria anotadas no app (Mais → Melhorias do app). O mestre muda o Status e responde; "
                                 "no PC, \"python ferramentas/pc.py melhorias\" lista as abertas.", "Controle de gastos")
    cab_m = [c[1] for c in abas["melhorias"]["colunas"]]
    validacao(ws_m, get_column_letter(cab_m.index("Status") + 1), ["nova", "em análise", "feita", "descartada"])
    ws_t = escrever("taxonomia", tax, largura={"Categoria": 16, "Subcategoria": 24})
    for i in range(2, len(tax) + 2):
        for j in (3, 4):
            ws_t.cell(i, j).alignment = Alignment(horizontal="center")

    resumo_mensal(wb, tax, abas)
    wb.save(saida)
    return {"lancamentos": len(lancs), "conferir": sum(1 for l in lancs if l["conferir"]), "itens": len(itens), "holerites": len(holerites),
            "taxonomia": len(tax), "taxonomia_nova": [t["categoria"] + "/" + t["subcategoria"] for t in tax[sum(len(c[1]) for c in TAX):]],
            "abas": wb.sheetnames}


def resumo_mensal(wb, tax, abas):
    """Aba "Resumo Mensal" só com fórmulas (o porteiro não lê nem mexe nela): permite usar a planilha mesmo sem o app.
    Últimos 13 meses contados a partir de hoje, por categoria/subcategoria, sem o grupo Reembolsável; o total deixa de fora
    o que está marcado "Fora dos totais" na Taxonomia (impostos, investimentos) — as mesmas regras dos totais do app."""
    cab = [c[1] for c in abas["lancamentos"]["colunas"]]
    L = "'" + abas["lancamentos"]["nome"] + "'!"
    col = lambda nome: L + "$" + get_column_letter(cab.index(nome) + 1) + ":$" + get_column_letter(cab.index(nome) + 1)
    VAL, DAT, GRU, CAT, SUB = col("Valor (R$)"), col("Data"), col("Grupo"), col("Categoria"), col("Subcategoria")
    ws = wb.create_sheet("Resumo Mensal", 0)
    ws["A1"] = "Resumo mensal — só fórmulas, atualiza sozinho (o app não usa esta aba; pode formatar à vontade)"
    ws["A1"].font = Font(bold=True, size=12)
    ws["A2"] = "Sem o grupo Reembolsável. O Total deixa de fora as linhas marcadas em \"Fora dos totais\" (impostos, investimentos)."
    ws["A2"].font = Font(italic=True, color="666666")
    meses = [get_column_letter(4 + i) for i in range(13)]  # D..P
    ws.append([])
    ws["A3"], ws["B3"], ws["C3"] = "Categoria", "Subcategoria", "Fora dos totais"
    for i, m in enumerate(meses):
        ws[m + "3"] = "=DATE(YEAR(TODAY()),MONTH(TODAY())-12,1)" if i == 0 else "=EDATE(" + meses[i - 1] + "3,1)"
        ws[m + "3"].number_format = "mmm/yy"
    ws["Q3"] = "Média 12 meses fechados"
    for c in range(1, 18):
        ws.cell(3, c).font = Font(bold=True)
        ws.cell(3, c).fill = PatternFill("solid", fgColor="E8EEF3")
    periodo = lambda m: DAT + ',">="&' + m + "$3," + DAT + ',"<"&EDATE(' + m + "$3,1)"
    ini = 4
    for k, t in enumerate(tax):
        r = ini + k
        ws.cell(r, 1, t["categoria"]); ws.cell(r, 2, t["subcategoria"]); ws.cell(r, 3, "sim" if t["foraTotais"] else "")
        for m in meses:
            ws[m + str(r)] = ("=SUMIFS(" + VAL + "," + CAT + ",$A" + str(r) + "," + SUB + ",$B" + str(r) + "," + GRU +
                              ',"<>Reembolsável",' + periodo(m) + ")")
        ws["Q" + str(r)] = "=AVERAGE(D" + str(r) + ":O" + str(r) + ")"
    fim = ini + len(tax) - 1
    fora = [t for t in tax if t["foraTotais"]]

    def soma_grupo(m, grupo):
        f = "SUMIFS(" + VAL + "," + GRU + ',"' + grupo + '",' + periodo(m) + ")"
        for t in fora:
            f += "-SUMIFS(" + VAL + "," + GRU + ',"' + grupo + '",' + CAT + ',"' + t["categoria"] + '",' + SUB + ',"' + t["subcategoria"] + '",' + periodo(m) + ")"
        return f

    linhas = [("Total (sem fora dos totais)", lambda m: "=" + soma_grupo(m, "Essencial") + "+" + soma_grupo(m, "Não essencial")),
              ("Essencial", lambda m: "=" + soma_grupo(m, "Essencial")),
              ("Não essencial", lambda m: "=" + soma_grupo(m, "Não essencial")),
              ("Reembolsável (fora do total)", lambda m: "=SUMIFS(" + VAL + "," + GRU + ',"Reembolsável",' + periodo(m) + ")"),
              ("Conferir: categoria fora da Taxonomia", lambda m: "=" + m + str(fim + 2) + "-SUMIFS(" + m + "$" + str(ini) + ":" + m + "$" + str(fim) +
               ",$C$" + str(ini) + ":$C$" + str(fim) + ',"<>sim")')]
    for j, (rot, f) in enumerate(linhas):
        r = fim + 2 + j
        ws.cell(r, 1, rot).font = Font(bold=j < 3)
        for m in meses:
            ws[m + str(r)] = f(m)
            ws[m + str(r)].font = Font(bold=j < 3)
        ws["Q" + str(r)] = "=AVERAGE(D" + str(r) + ":O" + str(r) + ")"
    for r in range(ini, fim + 2 + len(linhas)):
        for c in range(4, 18):
            ws.cell(r, c).number_format = "#,##0.00"
    ws.freeze_panes = "D4"
    ws.column_dimensions["A"].width = 30; ws.column_dimensions["B"].width = 24; ws.column_dimensions["C"].width = 8
    for m in meses + ["Q"]:
        ws.column_dimensions[m].width = 11


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    print(json.dumps(main(sys.argv[1], sys.argv[2]), ensure_ascii=False, indent=1, default=str))
