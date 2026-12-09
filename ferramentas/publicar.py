"""Publica no GitHub o estado atual da main como UM commit novo na branch "publicado" (repositório público):
o histórico e o e-mail locais não vão junto. Uso: python ferramentas/publicar.py "mensagem" """
import os
import subprocess
import sys

NOME = 'adrianlos88-ux'
EMAIL = '367165121+adrianlos88-ux@users.noreply.github.com'


def git(*a, **k):
    return subprocess.run(['git', *a], check=True, capture_output=True, text=True, encoding='utf-8', **k).stdout.strip()


if len(sys.argv) != 2:
    sys.exit(__doc__)
if git('status', '--porcelain'):
    sys.exit('Há mudanças sem commit na main. Faça o commit antes.')
env = dict(os.environ, GIT_AUTHOR_NAME=NOME, GIT_AUTHOR_EMAIL=EMAIL, GIT_COMMITTER_NAME=NOME, GIT_COMMITTER_EMAIL=EMAIL)
if git('rev-parse', 'main^{tree}') == git('rev-parse', 'publicado^{tree}'):
    sys.exit('Nada novo para publicar.')
c = git('commit-tree', 'main^{tree}', '-p', 'publicado', '-m', sys.argv[1], env=env)
git('branch', '-f', 'publicado', c)
subprocess.run(['git', 'push', 'origin', 'publicado:main'], check=True)
