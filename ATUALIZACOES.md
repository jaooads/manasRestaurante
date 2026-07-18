# Atualizações e segurança dos dados

## Primeira instalação com atualização automática (versão 1.1.0)

Esta versão ainda precisa ser instalada manualmente no computador do restaurante. Depois dela, as próximas versões serão detectadas pelo próprio aplicativo.

1. Feche o sistema no computador do restaurante.
2. Publique a versão `v1.1.0` no GitHub (instruções abaixo).
3. Baixe e execute o instalador da página **Releases** do GitHub.
4. Abra **Caixa > Configurações do Sistema**.
5. Confira o caminho do banco. Se os pedidos antigos não aparecerem, use **Importar banco antigo** e selecione o `database.sqlite` usado anteriormente.

O banco passa a ficar em `%APPDATA%\ManasRestaurante\dados\database.sqlite`. Os backups ficam em `Documentos\ManasRestaurante\Backups` e não são substituídos durante a atualização do aplicativo.

## Publicar a versão 1.1.0

Depois de revisar e salvar as alterações:

```powershell
git add .
git commit -m "Adiciona atualizações e backups automáticos"
git tag v1.1.0
git push origin main --follow-tags
```

O workflow `.github/workflows/release.yml` compilará o instalador e publicará os arquivos no GitHub Releases.

## Publicar as próximas versões

Com a árvore de trabalho limpa, use:

```powershell
npm version patch
git push origin main --follow-tags
```

Use `npm version minor` quando houver uma atualização maior. O número da tag e a versão do `package.json` precisam ser iguais.

## Comportamento no restaurante

- O sistema verifica atualizações alguns segundos após abrir.
- O download acontece em segundo plano.
- Quando estiver pronto, aparece **Reiniciar e instalar** em **Configurações do Sistema**.
- Antes da primeira sincronização do banco em cada versão, é criado um backup preventivo.
- Também é possível fazer um backup manual ou abrir a pasta de backups pela tela do Caixa.
- São mantidos os 30 backups mais recentes.
