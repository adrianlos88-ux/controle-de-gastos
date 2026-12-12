/* Porteiro — definições das abas da planilha (banco de dados).
 * Cada coluna: [campo, rótulo no cabeçalho, tipo, nuclear?]
 * tipo: t=texto, n=número, i=inteiro, d=data (AAAA-MM-DD), dh=data e hora (ISO), b=sim/não
 * nuclear = entra na assinatura que detecta edição manual feita na planilha. */
var PORTEIRO_VERSAO = '1.3.0';
var ESQUEMA_VERSAO = 3; // 2 (08/12/2026): abas Holerites, Entrada de Despesas e Melhorias; "IA vinculada" por aparelho · 3 (12/12/2026): metas com histórico (coluna "Vale desde")

var ABAS = {
  lancamentos: { nome: 'Lançamentos', prefixo: 'L', colunas: [
    ['data', 'Data', 'd', 1], ['descricao', 'Descrição', 't', 1], ['grupo', 'Grupo', 't', 1],
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['forma', 'Forma de Pagamento', 't', 1],
    ['origem', 'Origem', 't', 1], ['valor', 'Valor (R$)', 'n', 1], ['observacoes', 'Observações', 't', 1],
    ['estabelecimento', 'Estabelecimento', 't', 1], ['id', 'ID', 't', 0], ['lancadoPor', 'Lançado por', 't', 0],
    ['lancadoEm', 'Lançado em', 'dh', 0], ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0],
    ['versao', 'Versão', 'i', 0], ['documento', 'Documento', 't', 1], ['conferir', 'Conferir', 'b', 1],
    ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  itens: { nome: 'Itens', prefixo: 'I', colunas: [
    ['data', 'Data', 'd', 1], ['produto', 'Produto', 't', 1], ['descricao', 'Descrição Específica', 't', 1],
    ['categoria', 'Categoria', 't', 1], ['estabelecimento', 'Estabelecimento', 't', 1], ['quantidade', 'Quantidade', 'n', 1],
    ['valorUnitario', 'Valor Unitário (R$)', 'n', 1], ['valorTotal', 'Valor Total (R$)', 'n', 1], ['lancamento', 'Lançamento', 't', 1],
    ['observacoes', 'Observações', 't', 1], ['marca', 'Marca', 't', 1], ['unidade', 'Unidade/Volume', 't', 1],
    ['valorPadrao', 'Valor por Unidade Padrão (R$)', 'n', 1], ['unidadePadrao', 'Unidade Padrão', 't', 1], ['grupo', 'Grupo', 't', 1],
    ['id', 'ID', 't', 0], ['lancadoPor', 'Lançado por', 't', 0], ['lancadoEm', 'Lançado em', 'dh', 0],
    ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0], ['versao', 'Versão', 'i', 0],
    ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  estabelecimentos: { nome: 'Estabelecimentos', prefixo: 'E', colunas: [
    ['padrao', 'Nome no documento', 't', 1], ['nome', 'Nome amigável', 't', 1], ['cnpj', 'CNPJ', 't', 1],
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['grupo', 'Grupo', 't', 1],
    ['ensinadoPor', 'Ensinado por', 't', 0], ['ensinadoEm', 'Ensinado em', 'dh', 0], ['id', 'ID', 't', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  regras: { nome: 'Regras_Produto', prefixo: 'R', colunas: [
    ['padrao', 'Padrão do produto', 't', 1], ['grupo', 'Grupo', 't', 1], ['categoria', 'Categoria', 't', 1],
    ['subcategoria', 'Subcategoria', 't', 1], ['ensinadoPor', 'Ensinado por', 't', 0], ['ensinadoEm', 'Ensinado em', 'dh', 0],
    ['id', 'ID', 't', 0], ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  metas: { nome: 'Metas', prefixo: 'M', colunas: [
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['valor', 'Meta mensal (R$)', 'n', 1],
    ['desde', 'Vale desde (mês)', 't', 1], // AAAA-MM; vazio = desde sempre. A meta de um mês é a de "desde" mais recente até ele
    ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0], ['id', 'ID', 't', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  compras: { nome: 'Compras', prefixo: 'C', colunas: [
    ['item', 'Item', 't', 1], ['marca', 'Marca', 't', 1], ['quantidade', 'Quantidade', 't', 1], ['marcado', 'Marcado', 'b', 1],
    ['observacoes', 'Observações', 't', 1], ['criadoPor', 'Criado por', 't', 0], ['criadoEm', 'Criado em', 'dh', 0],
    ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0], ['id', 'ID', 't', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  ajustes: { nome: 'Previsão_Ajustes', prefixo: 'A', colunas: [
    ['mes', 'Mês', 't', 1], ['chave', 'Previsão', 't', 1], ['acao', 'Ação', 't', 1], ['por', 'Por', 't', 0],
    ['em', 'Em', 'dh', 0], ['id', 'ID', 't', 0], ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  documentos: { nome: 'Documentos', prefixo: 'D', colunas: [
    ['id', 'ID', 't', 0], ['tipo', 'Tipo', 't', 1], ['nome', 'Nome', 't', 1], ['arquivo', 'Arquivo (Drive)', 't', 0],
    ['enviadoPor', 'Enviado por', 't', 0], ['enviadoEm', 'Enviado em', 'dh', 0], ['status', 'Status', 't', 1],
    ['lancamentos', 'Lançamentos gerados', 'i', 1], ['observacoes', 'Observações', 't', 1], ['apagadoEm', 'Apagado em', 'dh', 0],
    ['competencia', 'Mês de referência', 't', 1], // AAAA-MM: extrato = mês do período, fatura = mês do vencimento, holerite = competência
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  // Holerites completos (renda): só vão ao aparelho de quem tem "Holerites completos: ver" (padrão: só o mestre)
  holerites: { nome: 'Holerites', prefixo: 'H', colunas: [
    ['dataCredito', 'Data do crédito', 'd', 1], ['competencia', 'Competência', 't', 1], ['tipo', 'Tipo', 't', 1],
    ['proventos', 'Proventos (R$)', 'n', 1], ['descontos', 'Descontos (R$)', 'n', 1], ['irrf', 'IRRF (R$)', 'n', 1],
    ['inss', 'INSS (R$)', 'n', 1], ['liquido', 'Líquido recebido (R$)', 'n', 1], ['detalhe', 'Detalhe', 't', 1],
    ['observacoes', 'Observações', 't', 1], ['id', 'ID', 't', 0], ['lancadoPor', 'Lançado por', 't', 0],
    ['lancadoEm', 'Lançado em', 'dh', 0], ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  // Aba simples para o mestre digitar despesas no PC; o porteiro move cada linha válida para Lançamentos
  entrada: { nome: 'Entrada de Despesas', colunas: [
    ['data', 'Data', 'd', 0], ['descricao', 'Descrição', 't', 0], ['valor', 'Valor (R$)', 'n', 0],
    ['categoria', 'Categoria', 't', 0], ['subcategoria', 'Subcategoria', 't', 0], ['grupo', 'Tipo (Essencial/Não essencial)', 't', 0],
    ['forma', 'Forma de Pagamento', 't', 0], ['estabelecimento', 'Estabelecimento', 't', 0], ['observacoes', 'Observações', 't', 0],
    ['situacao', 'Situação (preenchida pelo app)', 't', 0]] },
  // Ideias de melhoria do app digitadas por qualquer pessoa da casa (o mestre vê todas e responde)
  melhorias: { nome: 'Melhorias', prefixo: 'S', colunas: [
    ['texto', 'Melhoria', 't', 1], ['tela', 'Onde no app', 't', 1], ['status', 'Status', 't', 1], ['resposta', 'Resposta', 't', 1],
    ['criadoPor', 'Sugerido por', 't', 0], ['criadoEm', 'Sugerido em', 'dh', 0], ['alteradoPor', 'Alterado por', 't', 0],
    ['alteradoEm', 'Alterado em', 'dh', 0], ['id', 'ID', 't', 0], ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  taxonomia: { nome: 'Taxonomia', colunas: [
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['mostrar', 'Mostrar no app', 'b', 1],
    ['foraTotais', 'Fora dos totais', 'b', 1], ['ordem', 'Ordem', 'i', 1]] },
  pessoas: { nome: 'Pessoas', colunas: null }, // montada em colunasPessoas()
  sessoes: { nome: '_Sessões', oculta: true, colunas: [
    ['hash', 'Hash', 't', 0], ['email', 'E-mail', 't', 0], ['aparelho', 'Aparelho', 't', 0], ['criadaEm', 'Criada em', 'dh', 0],
    ['ultimoUso', 'Último uso', 'dh', 0], ['expiraEm', 'Expira em', 'dh', 0], ['revogadaEm', 'Revogada em', 'dh', 0],
    ['ia', 'IA vinculada', 'b', 0]] }, // por aparelho: o celular sem chave não desliga a IA do computador
  convites: { nome: '_Convites', oculta: true, colunas: [
    ['hash', 'Hash', 't', 0], ['email', 'E-mail', 't', 0], ['criadoEm', 'Criado em', 'dh', 0], ['expiraEm', 'Expira em', 'dh', 0],
    ['usadoEm', 'Usado em', 'dh', 0], ['criadoPor', 'Criado por', 't', 0]] },
  registro: { nome: 'Registro', colunas: [
    ['dataHora', 'Data/hora', 'dh', 0], ['email', 'E-mail', 't', 0], ['acao', 'Ação', 't', 0],
    ['resultado', 'Resultado', 't', 0], ['detalhe', 'Detalhe', 't', 0]] },
  config: { nome: '_Config', oculta: true, colunas: [['chave', 'Chave', 't', 0], ['valor', 'Valor', 't', 0]] }
};

function colunasPessoas() {
  var c = [
    ['email', 'E-mail', 't', 0], ['nome', 'Nome', 't', 0], ['papel', 'Papel', 't', 0], ['status', 'Status', 't', 0],
    ['convidadoEm', 'Convidado em', 'dh', 0], ['atualizadoEm', 'Atualizado em', 'dh', 0], ['ia', 'IA vinculada', 'b', 0]
  ];
  Comum.PERMISSOES.forEach(function (p) { c.push(['perm_' + p[0], p[1], 'b', 0]); });
  c.push(['restritas', 'Categorias restritas', 't', 0]);
  return c;
}

/* Tabelas sincronizadas com o app (têm id/versão/seq). */
var TABELAS_SYNC = ['lancamentos', 'itens', 'estabelecimentos', 'regras', 'metas', 'compras', 'ajustes', 'documentos', 'holerites', 'melhorias'];
var STATUS_MELHORIA = ['nova', 'em análise', 'feita', 'descartada'];

var LIMITES = {
  corpoMax: 16 * 1024 * 1024,      // bytes do corpo da requisição
  arquivoMax: 10 * 1024 * 1024,    // bytes de um documento
  opsMax: 300,
  conviteDias: 7,
  sessaoDias: 90,                  // validade renovada a cada uso
  falhasMax: 30,                   // tentativas de convite erradas em 10 min (toda a casa)
  registroMax: 5000,
  backupsMax: 14
};

var MIMES_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf', 'text/plain']; // text/plain: gasto escrito para o PC interpretar (só nota, 12/12/2026)

var ACOES_SEM_SESSAO = ['ping', 'resgatar_convite'];
