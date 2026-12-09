# DECISÕES: Lottus Invest
| Data | Decisão | Motivo | Quem decidiu |
| --- | --- | --- | --- |
| 09/12/2026 | v1 é só consulta; aplicar, resgatar e ofertas ficam na v2 | Teste do enxuto; risco CVM | Yuri |
| 09/12/2026 | Front web estático responsivo em `apps/invest` (sem Expo) | Sem código Expo no repo; padrão do repositório | Yuri |
| 09/12/2026 | Login por conta Supabase vinculada por convite (`invest_claim`); link pessoal legado segue só com posição | Extrato e informe são dados sensíveis | Yuri |
| 09/12/2026 | Informe de rendimentos sai como "documento informativo, sem valor fiscal oficial" até validação; validador a indicar | Implicação fiscal/CVM | Yuri |
| 09/12/2026 | MFA (TOTP) opcional no Invest na v1 (P1-01) | Dado financeiro, sem travar o acesso | Yuri |
| 09/12/2026 | Domínio do Invest: `invest.lottusfinance.com.br` com rotas por hash (P1-02) | Já é o usado no convite em produção | Yuri |
| 09/12/2026 | Maestro redige o texto do e-mail do convite (A5), sem promessa de oferta; vai ao jurídico antes de entrar em produção | Regra CVM: oferta só com convite do emissor; v1 só consulta | Yuri (autorizou a redação) |
| 09/12/2026 | G2 da Parte 1 fechado com suposições marcadas: aceite versionado, limites de reenvio (60 s, 3/h), SMTP e remetente seguem `[preencher]`/hipótese até o Yuri (P1-03, P1-04, P1-08, P1-09) | Gate G2(d): decisões abertas registradas como suposição | Maestro |
| 09/12/2026 | Sem aba Criar no Entrar; `#/criar` exige convite; rota `#/nova-senha` e `#/conta` adicionadas | Becos sem saída B1, B5, B6 do Designer | Maestro |
| 09/12/2026 | Migração de acesso aplicada direto em produção, sem branch | Escolha do Yuri entre branch de teste e aplicação direta; rollback salvo e corpos conferidos | Yuri |

## 09/12/2026 · 1.4 Vincular (Maestro)
- Sem aviso "Sua sessão terminou" para quem nunca teve sessão em `#/vincular`; aviso só se havia sessão.
- "Conta vinculada." não avança sozinha quando o aceite falha (dá tempo de ler o aviso); sem erro avança em 3 s.
- 401/JWT em `invest_me` leva a `#/entrar` com aviso de sessão, não a `#/sem-acesso`.
- Os dois clientes Supabase (persistido e anônimo) geram o aviso "Multiple GoTrueClient instances" no console; esperado, sem dado pessoal.

## 09/12/2026 · 1.5 Recuperar senha (Maestro)
- Espaço no fim da senha é aceito (igual criar/entrar; gerenciadores e frases-senha). Spec corrigida.
- 429 não oferece "Tentar de novo" (contagem de 60 s e trava já impedem); 5xx limpa formulário; rede mantém o digitado. Spec corrigida.
- Troca de senha por recuperação encerra a sessão em todos os dispositivos (`signOut` global): o Auth não revoga sessões ao trocar a senha e recuperar a conta costuma ser a resposta a acesso indevido. Mensagem informa o usuário.
