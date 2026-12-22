<div align="center">

<img src="apps/desktop/app-icon.svg" width="128" height="128" alt="Ícone do Lume: um coelho dormindo dentro de uma lua crescente" />

# Lume

**Finanças pessoais local-first. Você não preenche o Lume, você revisa.**

[![CI](https://github.com/localhost-ayu/lume/actions/workflows/ci.yml/badge.svg)](https://github.com/localhost-ayu/lume/actions/workflows/ci.yml)
[![Licença: GPL v3](https://img.shields.io/badge/licen%C3%A7a-GPL--3.0-8E7CC3)](LICENSE)
![Plataformas](https://img.shields.io/badge/plataformas-Windows%20%7C%20Linux-4E9C86)
![Local-first](https://img.shields.io/badge/local--first-offline%20por%20padr%C3%A3o-F6D3E8)
[![Feito com Tauri](https://img.shields.io/badge/feito%20com-Tauri%202-24C8DB)](https://v2.tauri.app)

[English](README.md) · Português

<img src=".github/assets/screenshot.png" width="900" alt="Tela inicial do Lume: saldo do mês, gráfico do fluxo do dinheiro e caixa de entrada" />

</div>

---

## O que é

O Lume é um app de finanças pessoais para desktop que guarda os seus dados no seu próprio computador. Funciona 100% offline, não tem conta, telemetria nem anúncios. A sincronização entre dispositivos é opcional e criptografada de ponta a ponta.

A ideia é simples: em vez de digitar cada gasto, você importa o extrato que o banco já te dá. O Lume lê, separa duplicadas, sugere categorias e percebe as contas que se repetem. O seu trabalho é dar uma olhada e confirmar.

## Funcionalidades

- **Importação de extrato com revisão.** CSV da conta e do cartão Nubank, CSV da conta Santander, e OFX da maioria dos bancos brasileiros. Nada vira dado antes de você confirmar, e toda importação pode ser desfeita.
- **Categorias que aprendem.** Suas regras, regras aprendidas com as suas correções e a memória de como você costuma classificar cada estabelecimento. Cada sugestão mostra por que foi feita.
- **Caixa de entrada.** Tudo o que ainda espera por você num lugar só: sem categoria, recorrências novas, regras sugeridas.
- **Recorrências e fechamento do mês.** Pagamentos recorrentes são detectados sozinhos, e cada mês ganha uma retrospectiva de para onde foi o dinheiro.
- **Adição rápida.** Digite `32,90 ifood` e pronto. `Ctrl+N` de qualquer lugar, `Ctrl+K` para a paleta de comandos.
- **Do seu jeito.** Temas (pastéis e preto e branco, chapados ou com gradiente), densidade, widgets do painel, perfis para pessoas diferentes no mesmo computador.
- **Privado desde o começo.** O banco local é criptografado com SQLCipher, com as chaves no cofre de credenciais do sistema. Backup automático antes de importações e migrações, e exportação completa a qualquer hora.
- **Sincronização opcional.** Entre os seus dispositivos por um servidor pequeno que você mesmo hospeda, ou por troca de arquivos. Os dados são criptografados no dispositivo; o servidor não consegue lê-los.

## Status

O Lume está em desenvolvimento ativo (`0.x`). Há builds para Windows e Linux; o Android está planejado. Mudanças incompatíveis podem acontecer até a `1.0`.

## Como compilar

Requisitos:

- Node.js 26 e pnpm (`corepack enable`)
- Rust stable
- Os [pré-requisitos do Tauri 2](https://v2.tauri.app/start/prerequisites/) para o seu sistema

```sh
pnpm install
pnpm dev          # app desktop com recarregamento automático
pnpm tauri build  # instaladores em apps/desktop/src-tauri/target/release/bundle
```

Verificações:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm e2e          # primeira vez: pnpm --filter @lume/desktop exec playwright install chromium
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

O servidor de sincronização fica em [`apps/api`](apps/api) (Hono no Cloudflare Workers e D1). O README dele tem o passo a passo de deploy.

### Estrutura do repositório

| Caminho              | O que tem                                            |
| -------------------- | ---------------------------------------------------- |
| `apps/desktop`       | Casca Tauri 2 (Rust) e o app React                   |
| `apps/api`           | Servidor de sincronização opcional                   |
| `packages/core`      | Lógica de domínio em TypeScript puro                 |
| `packages/importers` | Leitores de extrato e fixtures sintéticas            |
| `packages/db`        | Migrations e repositórios tipados                    |
| `packages/ui`        | Hooks, componentes, temas e traduções compartilhados |

## Contribuindo

Contribuições são bem-vindas. Leia o [CONTRIBUTING.md](CONTRIBUTING.md) antes de abrir um pull request e siga o [Código de Conduta](CODE_OF_CONDUCT.md).

Nunca anexe extratos bancários reais em issues ou pull requests. Arquivos de teste precisam ter dados inventados.

## Segurança e privacidade

- Achou uma vulnerabilidade? Veja o [SECURITY.md](SECURITY.md) e reporte em privado.
- Como o Lume trata dados pessoais, inclusive pela LGPD: [PRIVACY.md](PRIVACY.md).
- Termos de uso: [TERMS.md](TERMS.md).

## Licença

O Lume é software livre sob a [GNU General Public License v3.0](LICENSE).
