# Contributing to Lume

English · [Português](#contribuindo-com-o-lume)

Thanks for wanting to help. Lume is a small project, so a short note before starting saves everyone time: for anything bigger than a bug fix, open an issue first and describe what you have in mind.

## Ground rules

- **No real financial data, ever.** Statements, screenshots with real values, database files and backups stay off issues, pull requests and the repository. Fixtures in `packages/importers/fixtures` are made up and must stay that way.
- **Local-first stays local-first.** No telemetry, analytics or network calls outside the optional sync.
- **No AI or LLM features.** Smart behavior comes from local rules that adapt to use.
- Be kind. See the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setting up

See [Building from source](README.md#building-from-source). Before opening a pull request, run:

```sh
pnpm lint
pnpm typecheck
pnpm test
cargo fmt --check --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml -- -D warnings
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

## How we work

- **Branches** start from `main` and are named by type: `feature/…`, `fix/…`, `chore/…`, `refactor/…`, `docs/…`.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/) in English, for example `fix(importers): read card statements with inverted sign`. Scopes: `core`, `importers`, `ui`, `desktop`, `db`, `sync`, `api`, `theme`.
- **Pull requests** are squash-merged once CI is green. Keep them focused on one change.
- **New dependencies** need a reason in the pull request description.

## Code style

- TypeScript in `strict` mode, formatted by Prettier, checked by ESLint. Rust formatted by `rustfmt` and checked by `clippy`.
- Business rules live in pure functions in `packages/core` and `packages/importers`, with tests. The Rust side is only the shell: files, database, window, operating system.
- Prefer clear names over comments. Keep functions small and solutions simple.
- Money is stored as integer cents, never as floats.
- UI text goes through i18n, in Brazilian Portuguese and English.

## UI and design

- No emojis in the interface; icons come from Lucide.
- No shadows on cards; separation comes from surface color, thin borders and space.
- Red only for real errors, never for spending.
- Every screen handles its empty, loading and error states, works with the keyboard and keeps focus visible.
- Respect `prefers-reduced-motion`.

---

# Contribuindo com o Lume

[English](#contributing-to-lume) · Português

Obrigado por querer ajudar. O Lume é um projeto pequeno, então um recado antes de começar poupa o tempo de todo mundo: para qualquer coisa maior que uma correção de bug, abra uma issue antes e conte o que você tem em mente.

## Regras básicas

- **Nunca dados financeiros reais.** Extratos, prints com valores reais, arquivos de banco de dados e backups ficam fora das issues, dos pull requests e do repositório. As fixtures em `packages/importers/fixtures` são inventadas e precisam continuar assim.
- **Local-first continua local-first.** Sem telemetria, analytics ou chamadas de rede fora da sincronização opcional.
- **Sem recursos de IA ou LLM.** O comportamento inteligente vem de regras locais que se adaptam ao uso.
- Seja gentil. Veja o [Código de Conduta](CODE_OF_CONDUCT.md).

## Preparando o ambiente

Veja [Como compilar](README.pt-BR.md#como-compilar). Antes de abrir um pull request, rode:

```sh
pnpm lint
pnpm typecheck
pnpm test
cargo fmt --check --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml -- -D warnings
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

## Como trabalhamos

- **Branches** saem da `main` e têm o tipo no nome: `feature/…`, `fix/…`, `chore/…`, `refactor/…`, `docs/…`.
- **Commits** seguem [Conventional Commits](https://www.conventionalcommits.org/pt-br/) em inglês, por exemplo `fix(importers): read card statements with inverted sign`. Escopos: `core`, `importers`, `ui`, `desktop`, `db`, `sync`, `api`, `theme`.
- **Pull requests** entram por squash merge quando o CI está verde. Um assunto por pull request.
- **Dependências novas** precisam de justificativa na descrição do pull request.

## Estilo de código

- TypeScript em modo `strict`, formatado pelo Prettier e verificado pelo ESLint. Rust formatado pelo `rustfmt` e verificado pelo `clippy`.
- Regras de negócio ficam em funções puras em `packages/core` e `packages/importers`, com testes. O Rust é só a casca: arquivos, banco, janela, sistema operacional.
- Prefira nomes claros a comentários. Funções pequenas, soluções simples.
- Dinheiro é guardado em centavos inteiros, nunca em ponto flutuante.
- Textos da interface passam pelo i18n, em português do Brasil e inglês.

## Interface e design

- Sem emojis na interface; ícones vêm do Lucide.
- Sem sombra em cards; a separação vem da cor da superfície, bordas finas e espaço.
- Vermelho só para erro de verdade, nunca para gasto.
- Toda tela trata os estados vazio, carregando e erro, funciona pelo teclado e mantém o foco visível.
- Respeite `prefers-reduced-motion`.
