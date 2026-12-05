# Security Policy

English · [Português](#política-de-segurança)

## Supported versions

Lume is in `0.x`. Only the latest release receives security fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through GitHub: go to the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/localhost-ayu/lume/security/advisories/new)).

Include what you found, how to reproduce it and what an attacker could do with it. Never send real financial data; use made-up values.

What to expect:

- An acknowledgement within 7 days.
- An assessment and, if confirmed, a plan for a fix.
- Credit in the release notes, if you want it.

## Scope

Especially welcome: anything that exposes the local database or its keys, breaks the end-to-end encryption of sync, lets a sync server or another device read or change data it shouldn't, or makes the app reach the network when sync is off.

## How Lume protects data

- The local database is encrypted with SQLCipher. Keys live in the operating system's credential store, never in plain files.
- Sync data is encrypted on the device with AES-256-GCM before it leaves; the server only stores sealed blobs and a hash of each device token.
- Invite codes are single-use, expire in 10 minutes and are never sent to the server in plain text.

---

# Política de Segurança

[English](#security-policy) · Português

## Versões com suporte

O Lume está na `0.x`. Só a versão mais recente recebe correções de segurança.

## Como reportar uma vulnerabilidade

Por favor, **não abra uma issue pública** para problemas de segurança. Reporte em privado pelo GitHub: vá na aba **Security** do repositório e escolha **Report a vulnerability** ([link direto](https://github.com/localhost-ayu/lume/security/advisories/new)).

Conte o que você encontrou, como reproduzir e o que alguém mal-intencionado conseguiria fazer. Nunca envie dados financeiros reais; use valores inventados.

O que esperar:

- Uma confirmação de recebimento em até 7 dias.
- Uma avaliação e, se confirmado, um plano de correção.
- Crédito nas notas da versão, se você quiser.

## Escopo

São especialmente bem-vindos: qualquer coisa que exponha o banco local ou as chaves dele, quebre a criptografia de ponta a ponta da sincronização, permita que um servidor de sincronização ou outro dispositivo leia ou altere dados que não deveria, ou faça o app acessar a rede com a sincronização desligada.

## Como o Lume protege os dados

- O banco local é criptografado com SQLCipher. As chaves ficam no cofre de credenciais do sistema operacional, nunca em arquivo aberto.
- Os dados da sincronização são criptografados no dispositivo com AES-256-GCM antes de sair; o servidor só guarda pacotes selados e um hash do token de cada dispositivo.
- Códigos de convite valem uma vez só, expiram em 10 minutos e nunca chegam ao servidor em texto aberto.
