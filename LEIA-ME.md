# Controle Semanal de Peso — Tirzepatida

Sistema web para acompanhar pacientes em tratamento com tirzepatida. Ele registra pessoa, público, data de início, peso inicial, peso atual, dose (mg), pesagens semanais e peso perdido.

Funciona no computador e no celular. É feito em HTML, CSS e JavaScript, e os dados ficam numa **Planilha Google da sua conta Gmail**.

## Estrutura

```
controle-peso/
├── index.html            ← abre o sistema
├── css/style.css
├── js/store.js           ← onde os dados são salvos (navegador ou planilha)
├── js/app.js             ← telas e regras
└── apps-script/Codigo.gs ← código que vai dentro da Planilha Google
```

## 1. Abrir no VS Code

1. Instale a extensão **Live Server** no VS Code.
2. Clique com o botão direito em `controle-peso/index.html` e escolha **Open with Live Server**.
3. O sistema abre no navegador. Até você conectar a planilha, os dados ficam salvos **só neste navegador**.

Para testar no celular, ligue-o na mesma rede Wi-Fi e acesse `http://IP-DO-COMPUTADOR:5500/controle-peso/`.

## 2. Conectar a Planilha Google

1. Entre em [sheets.google.com](https://sheets.google.com) com seu Gmail e crie uma planilha em branco. Ex.: "Controle de Peso".
2. Abra o menu **Extensões → Apps Script**.
3. Apague o código que estiver lá, cole todo o conteúdo de `apps-script/Codigo.gs` e salve (ícone 💾).
4. No seletor de funções, escolha **configurar** e clique em **▶ Executar**.
   - O Google vai pedir autorização. Clique em *Revisar permissões*, escolha sua conta, depois *Avançado → Acessar projeto (não seguro)* e *Permitir*. O aviso aparece porque o script é seu e não passou por verificação do Google.
   - Abra o **Registro de execução** e anote o **usuário `admin` e a senha provisória** que aparecem lá.
5. Clique em **Implantar → Nova implantação**.
   - Tipo: **App da Web**
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - Clique em **Implantar** e copie a **URL do app da Web** (termina em `/exec`).
6. No sistema, na tela de login, clique em **alterar conexão → Planilha Google**, cole a URL e salve.
7. Entre com `admin` e a senha provisória. O sistema vai pedir que você **crie uma senha nova**.
   - Se já houver dados do modo local neste navegador e a planilha estiver vazia, o sistema pergunta se você quer enviá-los para a planilha.

Pronto. Agora qualquer computador ou celular com a URL acessa os mesmos dados, depois de entrar com usuário e senha.

> **Mudou o `Codigo.gs`?** Vá em *Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar*. Só salvar não atualiza o app publicado.

## Login e usuários

- **Cadastro da equipe:** em **Ajustes → Usuários**, o administrador cria um usuário para cada pessoa da equipe, com uma senha provisória. No primeiro acesso, a pessoa é obrigada a trocar essa senha.
- **Perfis:**
  - **Equipe:** vê e edita **somente os pacientes que ela cadastrou**, com as pesagens e medidas deles.
  - **Administrador:** vê **todos** os pacientes, filtra por responsável, gerencia usuários e restaura backups na planilha.
- **Transferir paciente:** o administrador abre o paciente, clica em **Editar → Responsável** e escolhe outro usuário.
- **Regra no servidor:** o Apps Script só devolve a cada pessoa os pacientes dela. Mesmo alguém que mexa no navegador não enxerga dados de outro usuário.
- **Conexão já gravada:** o endereço da planilha está embutido no sistema, então cada aparelho abre direto na tela de usuário e senha. Sozinho, ele não dá acesso a nada.
- **Bloquear alguém:** edite o usuário e marque **Bloqueado**. O acesso é cortado na hora, inclusive em sessões que já estavam abertas.
- **Regras de senha:**
  - Senhas novas usam **somente números**, de **6 a 12 dígitos**. Sequências óbvias, como 123456 ou 111111, são recusadas.
  - No celular, o campo abre o teclado numérico.
  - Senhas antigas com letras continuam funcionando: no login, toque em **"Minha senha tem letras"** para abrir o teclado completo.
  - Depois de 5 senhas erradas, o usuário fica bloqueado por 15 minutos.
- **Senha provisória:** ao criar um usuário, o botão **Gerar** cria uma senha numérica de 8 dígitos para entregar à pessoa.
- **Sessão:** dura até 6 horas e o sistema também sai sozinho após 30 minutos sem uso. Ao fechar a aba, é preciso entrar de novo.
- **Esqueceu a senha do admin?** No Apps Script, execute a função `redefinirSenhaAdmin`. Ela gera uma nova senha provisória no Registro de execução.
- **Modo "Neste navegador":** sem planilha, o sistema pede uma senha local, que só trava a tela daquele navegador. Se você esquecer essa senha, é preciso apagar os dados locais. Por isso, faça backups.

### Segurança

- A opção "Qualquer pessoa" significa que a URL responde a qualquer um, **mas os dados só saem depois de um login válido**.
- As senhas ficam guardadas na aba `Usuarios` apenas como hash com salt, nunca em texto. A planilha continua privada na sua conta Google: não a compartilhe por link.
- No modo Planilha, **nenhum dado de paciente fica salvo no aparelho**. Ele só fica na memória enquanto a aba está aberta.
- Peso e medicação são **dados de saúde (LGPD)**. Cada pessoa deve ter o próprio usuário, e ninguém deve compartilhar senha.

## 3. Publicar online (opcional)

Para acessar de fora da sua rede, publique a pasta `controle-peso` gratuitamente no **GitHub Pages**, no **Netlify** ou no **Vercel**. Os dados continuam na sua planilha, e o site só mostra a interface.

## Funcionalidades

- **Painel:** pacientes ativos, total de kg perdidos, perda média (%), pendentes da semana, maiores perdas, últimas pesagens e resumo por público.
- **Pacientes:** busca, filtro por público e situação, e ordenação. No celular, a tabela vira cartões.
- **Ficha do paciente:** início, peso inicial e atual, kg e % perdidos, dose atual, meta ou IMC, gráfico da evolução e histórico semanal com variação.
- **Medidas corporais:** cintura, abdômen, quadril, braço e coxa, em cm.
  - As medidas iniciais ficam no cadastro do paciente, na aba **Medidas iniciais**.
  - A cada pesagem, use a aba **Medidas corporais**. Também dá para registrar só medidas numa data, sem peso.
  - A ficha mostra inicial × atual × diferença e o gráfico da cintura. O painel mostra a média de cintura perdida.
- **Efeitos colaterais e adesão:** na aba **Efeitos** do registro, marque o que o paciente relatou e a intensidade.
  - Opções: náusea, vômito, intestino preso, diarreia, refluxo, dor abdominal, falta de apetite, cansaço, tontura, reação no local e dose esquecida.
  - A ficha mostra a frequência de cada efeito e os relatos recentes.
- **Lembrete por WhatsApp:** botão no painel e na ficha que abre o WhatsApp com a mensagem pronta. É preciso ter o telefone cadastrado.
- **Aplicações desta semana:** o painel prevê a próxima aplicação de cada paciente (última aplicação + 7 dias) e destaca as atrasadas.
- **Atenção clínica:** o painel lista pacientes com efeito intenso nos últimos 14 dias e pacientes há 4 semanas ou mais na mesma dose (abaixo de 15 mg). É só um lembrete para a equipe revisar com o médico.
- **Relatório do paciente:** o botão **Relatório** na ficha abre uma página pronta para **imprimir ou salvar em PDF**, com dados, gráficos, medidas, registros e efeitos.
- **Backup automático (admin):** toda segunda-feira, por volta das 3h, o sistema faz uma cópia da planilha na pasta *Controle de Peso - Backups* do seu Google Drive e mantém as 8 mais recentes. Para ativar, execute `instalarBackup` uma vez no Apps Script. Em **Ajustes**, você vê o último backup e pode fazer um na hora.
- **Histórico de alterações (admin):** em **Ajustes**, mostra quem entrou, cadastrou, editou ou excluiu algo, e quando.
- **Alertas clínicos automáticos** (em *Atenção clínica* e na ficha):
  - **Perda rápida:** mais de 1,5 kg por semana ou mais de 2% do peso por semana.
  - **Platô:** menos de 0,5 kg em 3 semanas.
  - **Ganho:** 1 kg ou mais na última pesagem.
  - **Sem registro:** mais de 21 dias sem nenhum registro.
- **Conquistas:** marcos de 5%, 10%, 15% e 20% de perda e da meta de peso, com botão de **parabéns** pelo WhatsApp. O painel mostra as conquistas dos últimos 21 dias.
- **Resultados** (menu lateral ou botão no painel): curva média de perda por semana de tratamento, com todos os pacientes alinhados pelo início.
  - Mostra quantos perderam 5%, 10% ou 15% e a perda média nas semanas 4, 8, 12…
  - Dá para filtrar por público. A equipe vê só os próprios pacientes, e o admin vê todos.
- **Exames e sinais vitais:** na aba **Exames** do registro: pressão arterial, glicemia de jejum, HbA1c, colesterol total e triglicerídeos. A ficha e o relatório mostram o primeiro e o último valor.
- **Consentimento LGPD:** caixa no cadastro do paciente. O servidor grava a data e quem registrou, e a ficha avisa quando falta.
- **Link do paciente** (só com a planilha): na ficha, o botão **Link do paciente** gera um link pessoal para o paciente enviar peso, dose, cintura e efeitos pelo celular, **sem senha**.
  - O link **só permite enviar**: não mostra nenhum dado.
  - Vale por 120 dias, aceita até 6 envios por dia e pode ser desativado ou trocado a qualquer momento.
  - O que o paciente envia aparece como *"enviado pelo paciente"* e no painel, em **Enviados pelos pacientes**.
- **Estoque de medicação:** na ficha, **Registrar compra** guarda a data, a quantidade de **frascos-ampola** e os **mg de cada frasco** (padrão: 15 mg).
  - O sistema soma as doses aplicadas registradas desde a primeira compra e mostra o **saldo em mg**, os frascos fechados e o frasco aberto, **quantas doses ainda restam** na dose atual e a **data prevista da última dose**.
  - A tabela de **rendimento** mostra quantas doses cada frasco dá. Com 15 mg: 2,5 mg → 6 doses; 5 mg → 3; 7,5 mg → 2; 10 mg → 1 com sobra de 5 mg; 12,5 mg → 1 com sobra de 2,5 mg; 15 mg → 1.
  - Quando resta 1 dose ou menos, o paciente aparece na *Atenção clínica*, e a ficha mostra o botão **Avisar sobre reposição** pelo WhatsApp.
  - A conta considera a dose informada em cada registro. Perdas na aplicação ou no frasco não entram, então confira o saldo físico de vez em quando.
- **App no celular:** o sistema pode ser instalado com ícone próprio e abre em tela cheia. No Android/Chrome, use **⋮ → Instalar app** ou **Adicionar à tela inicial**. No iPhone/Safari, use **Compartilhar → Adicionar à Tela de Início**.
- **Datas:** sempre no formato brasileiro **dd/mm/aaaa**. Digite só os números, que as barras entram sozinhas, ou use o botão 📅.
- **Pesagem da semana:** registra peso e dose de vários pacientes em sequência, para uma mesma data.
- **Situação automática:** *Em dia* (até 7 dias desde a última pesagem), *Pendente* (8 a 14 dias) ou *Atrasado* (mais de 14 dias).
- **Exportação:** resumo por paciente e todas as pesagens em CSV, que abre no Excel; backup e restauração em JSON.

## Planilha

Na planilha, a aba `Pacientes` tem uma linha por pessoa e a aba `Registros` tem uma linha por pesagem ou medição, ligada ao paciente pelo `pacienteId`. As datas ficam gravadas como `AAAA-MM-DD`, para ordenar corretamente, e o sistema mostra tudo em dd/mm/aaaa. Evite editar a coluna `id` direto na planilha.

**Atualizou o `Codigo.gs` para a versão com medidas?** Cole o código novo e publique uma **nova versão** da implantação. As colunas novas (`cinturaInicial`, `cintura` etc.) são criadas sozinhas no fim das abas, sem apagar nada.
