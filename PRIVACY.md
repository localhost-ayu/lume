# Privacy and Data Protection (LGPD)

English · [Português](#privacidade-e-proteção-de-dados-lgpd)

Last updated: December 5, 2026.

Lume is built so that your financial data never has to leave your device. This page explains what the app stores, where, and how this fits Brazil's General Data Protection Law (LGPD, Law 13.709/2018).

## Short version

- The Lume project **collects no data**. No account, no telemetry, no analytics, no ads, no tracking.
- Everything you put in Lume stays **on your device**, in an encrypted database.
- The app only touches the network if **you** turn on sync with a server.
- Sync data is **end-to-end encrypted**: the server cannot read your finances.

## What is stored on your device

Transactions, accounts, categories, rules, recurring bills, settings, profile name and photo, themes, imported statement staging and automatic backups. The database is encrypted with SQLCipher, and its keys are kept in the operating system's credential store (Windows Credential Manager, or the Secret Service keyring on Linux, such as GNOME Keyring or KWallet).

You control this data completely: you can export everything, restore backups or delete it by removing the app's data folder.

## Sync

Sync is off until you turn it on. When it's on, there are two ways it can work:

**File exchange.** You export a `.lumesync` file and open it on your other device. The file is not encrypted and holds your changes, so handle it like a bank statement and delete it after use.

**Sync server.** Devices exchange changes through a server that you, or someone you trust, hosts from `apps/api`. That server stores:

| Data                                             | Readable by the server?                      | Why                                                        |
| ------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------- |
| Your changes (transactions, settings…)           | No, encrypted on the device with AES-256-GCM | To deliver them to your other devices                      |
| Device names you choose (for example "Notebook") | Yes                                          | To list devices and let you turn one off                   |
| Creation and last-seen dates of each device      | Yes                                          | Same as above                                              |
| A hash of each device's access token             | Only the hash                                | To authenticate the device                                 |
| Invite codes                                     | Only a slow hash, plus the wrapped key       | To let a new device join; single-use, expire in 10 minutes |

The hosting provider (for example Cloudflare) may also keep technical logs such as IP addresses under its own policy.

Removing a device revokes its access. Encrypted batches stay on the server until its operator deletes them; without the key, which never leaves your devices, they cannot be read.

## LGPD

- **The Lume project is not a data controller or processor** of your data, because it never receives it. Lume is a tool that runs under your control.
- When you use Lume only for yourself, your personal finances stay in the personal, non-economic use that falls outside the LGPD (art. 4, I).
- **Whoever hosts a sync server for other people acts as controller** of the data that server keeps (table above). That person or organization must, among other things, have a legal basis for the processing, inform users, keep data secure and answer data subject requests (art. 18: confirmation, access, correction, deletion, portability and others).
- Lume helps with these rights by design: access and portability through full export; correction through the app itself; deletion by removing the local data and asking the server operator to delete the space.
- Financial data can reveal sensitive information. Lume's local encryption and end-to-end encrypted sync exist to reduce that risk.

## Children

Lume is not aimed at children and collects nothing about anyone.

## Contact

Questions about this page: open an issue on the repository. Security problems: follow [SECURITY.md](SECURITY.md). If you use someone else's sync server, contact that server's operator about the data it keeps.

---

# Privacidade e Proteção de Dados (LGPD)

[English](#privacy-and-data-protection-lgpd) · Português

Última atualização: 5 de dezembro de 2026.

O Lume foi feito para que os seus dados financeiros nunca precisem sair do seu dispositivo. Esta página explica o que o app guarda, onde, e como isso se encaixa na Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).

## Resumo

- O projeto Lume **não coleta dados**. Sem conta, sem telemetria, sem analytics, sem anúncios, sem rastreamento.
- Tudo o que você coloca no Lume fica **no seu dispositivo**, num banco de dados criptografado.
- O app só usa a rede se **você** ligar a sincronização com um servidor.
- Os dados da sincronização são **criptografados de ponta a ponta**: o servidor não consegue ler as suas finanças.

## O que fica no seu dispositivo

Transações, contas, categorias, regras, recorrências, ajustes, nome e foto do perfil, temas, importações em revisão e backups automáticos. O banco é criptografado com SQLCipher, e as chaves ficam no cofre de credenciais do sistema operacional (Gerenciador de Credenciais no Windows, ou o chaveiro Secret Service no Linux, como o GNOME Keyring ou o KWallet).

Você tem controle total sobre esses dados: pode exportar tudo, restaurar backups ou apagar tudo removendo a pasta de dados do app.

## Sincronização

A sincronização fica desligada até você ligar. Quando está ligada, ela pode funcionar de dois jeitos:

**Troca de arquivos.** Você exporta um arquivo `.lumesync` e abre no outro dispositivo. O arquivo não é criptografado e contém as suas alterações, então trate como um extrato bancário e apague depois de usar.

**Servidor de sincronização.** Os dispositivos trocam alterações por um servidor que você, ou alguém de confiança, hospeda a partir de `apps/api`. Esse servidor guarda:

| Dado                                                           | O servidor consegue ler?                           | Para quê                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ |
| Suas alterações (transações, ajustes…)                         | Não, criptografadas no dispositivo com AES-256-GCM | Entregar aos seus outros dispositivos                                    |
| Nomes de dispositivo que você escolhe (por exemplo "Notebook") | Sim                                                | Listar os dispositivos e permitir desligar um                            |
| Datas de criação e último acesso de cada dispositivo           | Sim                                                | Mesmo motivo acima                                                       |
| Um hash do token de acesso de cada dispositivo                 | Só o hash                                          | Autenticar o dispositivo                                                 |
| Códigos de convite                                             | Só um hash lento, mais a chave embrulhada          | Deixar um dispositivo novo entrar; valem uma vez e expiram em 10 minutos |

O provedor de hospedagem (por exemplo a Cloudflare) também pode guardar registros técnicos, como endereços IP, segundo a política dele.

Remover um dispositivo revoga o acesso dele. Os pacotes criptografados ficam no servidor até quem o opera apagá-los; sem a chave, que nunca sai dos seus dispositivos, eles não podem ser lidos.

## LGPD

- **O projeto Lume não é controlador nem operador** dos seus dados, porque nunca os recebe. O Lume é uma ferramenta que roda sob o seu controle.
- Quando você usa o Lume só para si, as suas finanças pessoais ficam no uso particular e não econômico, fora do alcance da LGPD (art. 4º, I).
- **Quem hospeda um servidor de sincronização para outras pessoas atua como controlador** dos dados que esse servidor guarda (tabela acima). Essa pessoa ou organização precisa, entre outras coisas, ter uma base legal para o tratamento, informar as pessoas usuárias, manter os dados seguros e atender aos pedidos dos titulares (art. 18: confirmação, acesso, correção, eliminação, portabilidade e outros).
- O Lume facilita esses direitos desde o desenho: acesso e portabilidade pela exportação completa; correção pelo próprio app; eliminação removendo os dados locais e pedindo a quem opera o servidor que apague o espaço.
- Dados financeiros podem revelar informações sensíveis. A criptografia local e a sincronização de ponta a ponta existem para reduzir esse risco.

## Crianças

O Lume não é voltado a crianças e não coleta nada sobre ninguém.

## Contato

Dúvidas sobre esta página: abra uma issue no repositório. Problemas de segurança: siga o [SECURITY.md](SECURITY.md). Se você usa o servidor de sincronização de outra pessoa, fale com quem o opera sobre os dados que ele guarda.
