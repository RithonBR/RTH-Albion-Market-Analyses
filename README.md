# RTH Albion Market Analyses

Conjunto de ferramentas de mercado para **Albion Online** — flip, craft, refino, trabalhadores, Mercado Negro, cozinha, fazenda e mais. Sem servidor: os preços chegam direto da API pública do [Albion Online Data Project](https://www.albion-online-data.com/).

---

## Ferramentas

### 💰 Flip
Encontra rotas de compra e venda entre cidades com maior margem de lucro. Mostra cidade de origem, destino, lucro por unidade, margem percentual e volume diário para você saber se tem giro suficiente antes de investir. Filtros extras: **budget máximo de compra** e **volume mínimo diário** (ambos com 0 = sem limite), além de busca por nome e paginação na tabela de resultados.

### ⚒️ Craft
**Ranking por categoria** — Lista todos os itens de uma categoria (armas, armaduras, bolsas, etc.) ordenados por lucro, com volume diário para filtrar o que realmente tem saída.

**Calculadora** — Escolha qualquer item com receita, defina cidade de compra dos materiais (incluindo **Multi-Cidades** — menor preço por material em todas as cidades), cidade de venda, encantamento, número de crafts, retorno de recursos (RRR), uso de foco e bônus de cidade. As colunas **Comprar (N×)** e **Custo (N×)** mostram quantidade bruta e custo total para todos os crafts. A coluna **Coletou** permite marcar materiais já coletados — eles ficam riscados e saem do custo total. O botão ↺ atualiza os preços sem resetar o item ou as configurações.

### 🔥 Refino
**Ranking** — Lucro do refino de recursos brutos em refinados (madeira, minério, couro, fibra, pedra). As colunas Bruto e Tier abaixo mostram o menor preço encontrado e a cidade mais barata. Clique em qualquer item para abrir direto na calculadora.

**Calculadora** — Defina recurso, tier, encantamento, número de refinamentos e cidade de compra (com opção **Multi-Cidades**). Adicione o campo **Bônus (%)** para sobrescrever o bônus de retorno da cidade. Mostra custo efetivo, receita líquida e lucro total. A coluna **Coletou** marca materiais já coletados (riscados, saem do custo). O botão ↺ atualiza os preços sem resetar configurações.

### 🔗 Refino a Venda
Calculadora de cadeia completa: craft de um item com refino dos materiais do zero. Para cada material refinado da receita, mostra o preço de compra pronto no mercado e o custo de refinar a partir do recurso bruto. Sub-linhas exibem os insumos brutos necessários com cidade mais barata (Multi-Cidades disponível).

Dois cards de resultado lado a lado:
- **Refinar do zero** — custo com breakdown de taxa de refino, taxa de craft, receita líquida e lucro.
- **Comprar refinado** — mesmo breakdown mas usando preço de mercado do material já refinado.

A coluna **Coletou** permite marcar qualquer linha ou sub-linha já coletada — o item fica riscado e sai do custo dos dois cards. O botão ↺ atualiza os preços sem resetar item, configurações ou marcações de Coletou.

Permite comparar diretamente qual cenário é mais lucrativo para cada item e encantamento.

### ⚫ Mercado Negro
Calcula o lucro de craftar itens e vender diretamente ao Mercado Negro em Caerleon, que tem ordens de compra automáticas — sem precisar esperar comprador. Filtra por categoria, tier e encantamento.

### 🧪 Cozinha & Alquimia
Ranking de lucratividade de receitas de comida e poções. Mostra a receita total do craft (já considerando que cada receita produz várias unidades), custo dos ingredientes, melhor cidade de venda e volume diário.

### 🌾 Fazenda
Três abas de análise de produção agrícola, com suporte a **foco** em todas elas:

**Aba Plantas** — Compara o custo de sementes com o preço de venda do que você colhe (lavoura e jardim de ervas). Ajuste o rendimento por semente, ciclos de colheita por dia e se está usando foco (reduz custo efetivo de sementes via retorno de recursos).

**Aba Animais** — Calcula a lucratividade de cada animal de pasto (Galinha T3, Cabra T4, Ganso T5, Ovelha T6, Porco T7, Vaca T8). Busca preços de filhote, alimento favorito e produto recorrente (ovos/leite). Calcula lucro por ciclo de 22h e lucro por dia. Suporta **premium** (dobra a produção de ovos/leite) e **foco** (reduz consumo de alimento via retorno de recursos). O Porco não tem produto recorrente — só carne ao ser abatido no açougue.

**Aba Selaria** — Mostra até **3 linhas por montaria** representando etapas diferentes do processo:
- **Crescer** — compra filhote, vende adulto sem sela
- **Selar** — compra adulto + materiais (couro ou prancha), vende montaria selada
- **Filhote→Selado** — pipeline completo: compra filhote + materiais, vende selada

Inclui cavalos, bois, veados, alce (pasto) e montarias raras da selaria (Lobo Feroz, Javali, Urso, Salamandra, Mamute, Puma, Draco e todas as faccionais T5/T8). Foco reduz a quantidade efetiva de materiais de selagem. Coluna de volume diário baseada no histórico dos últimos 7 dias.

> Dados confirmados (albionfreemarket.com): ciclo 22h · 9 alimentos favoritos/ciclo · ~9 produtos/ciclo · premium dobra ovos/leite. Baby-back sem nurturing: Galinha 60% · Cabra 73% · Ganso 80% · Ovelha 87% · Porco 91% · Vaca 93%.

### 👷 Trabalhadores
Configure seus trabalhadores com as fórmulas reais do jogo e veja o lucro diário por tipo de diário.

**Aba Configuração** — Adicione quantos grupos quiser (ilha, guild hall, etc.) e configure por grupo: tipo de trabalhador, quantidade, tier do trabalhador, tier da casa e troféus instalados. O site calcula em tempo real a felicidade (troféus de tipo +10pts/tier, genéricos +5pts/tier), o rendimento resultante (100% + 0,5% × pts, máximo 150%) e os recursos devolvidos por diário.

**Aba Mercado** — Com a configuração salva, busca o preço do diário cheio na cidade mais barata e o valor dos recursos devolvidos na melhor cidade de venda. Mostra lucro por diário e lucro total por dia para cada grupo, levando em conta o ciclo de 22h (≈ 1,09 diários/dia por trabalhador).

> Fórmula de rendimento: `min(150%, 100% + 0,5% × pontos_de_troféu)`. Trabalhador de tier acima do diário entrega 150% automaticamente, sem precisar de troféus.

### 🔄 Transmutação
Calcula o lucro de converter 2× recurso refinado T(n) em 1× T(n+1) na estação de transmutação. Mostra custo, taxa da estação e lucro líquido para cada par de recursos e tier.

### ✨ Aprimoramento (Encantamento)
Encontra os itens mais lucrativos de encantar: compra o item base, aplica runas/almas/relíquias e vende o item aprimorado. Calcula custo dos materiais de aprimoramento e margem.

### 📊 Top Items
Ranking dos itens com maior volume de trades nos últimos 7 dias em todas as cidades principais. Útil para identificar o que tem liquidez antes de montar estoque.

### 🛒 Compras
Lista de compras com alertas automáticos. Adicione itens com preço-alvo e o site avisa (com som e notificação) quando o preço cair abaixo do limite configurado — enquanto o site estiver aberto.

### 📒 Trades (Ledger)
Registre suas operações de compra e venda para acompanhar o lucro real. Tudo fica salvo no navegador. Mostra total investido, total recebido, lucro acumulado e ROI.

### 📈 Gold
Gráfico e histórico do preço do Gold coin por servidor.

### 🔧 Utilitários
- **Diários de fama** — Lucro de comprar diários vazios, encher jogando e vender cheios.
- **Tabela de RRR** — Mostra o retorno de recursos em cada nível de bônus base.
- **Reparo** — Estima o custo de reparar um item com base no valor de crafting e no desgaste.

### 🔍 Itens
Busca qualquer item e mostra preços atuais por cidade e qualidade, histórico em gráfico e link para abrir no painel completo.

### 📡 Cliente
Guia para instalar o Albion Data Client — o app que envia os preços do jogo para o banco de dados coletivo que alimenta este site.

---

## Instalação e uso local

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
# 1. Clone o repositório
git clone https://github.com/seu-usuario/rth-albion-market.git
cd rth-albion-market

# 2. Instale as dependências
npm install

# 3. Rode em modo de desenvolvimento
npm run dev
# → abre em http://localhost:5173 com hot-reload

```

---

## Atualizar receitas após patch do jogo

Quando a Sandbox Interactive lança um patch com itens novos:

```bash
curl -o items.json https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/items.json
curl -o formatted_items.json https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.json
python3 scripts/prep_items.py items.json formatted_items.json public/data/items.json
npm run build
```

---

## Estrutura do projeto

```
src/
├── App.jsx               # Roteamento por hash, sidebar e topbar
├── styles.css            # Todo o CSS (sem framework)
├── lib/
│   ├── api.js            # Chamadas à API (cache 3min, até 4 paralelas)
│   ├── calc.js           # Fórmulas: imposto, RRR, taxa da estação
│   ├── constants.js      # Cidades, cores, grupos de categorias
│   ├── items.js          # Catálogo de itens, busca, encantamentos
│   ├── settings.jsx      # Ajustes salvos no localStorage
│   └── alerts.jsx        # Lista de compras e verificação automática
├── components/
│   ├── ui.jsx            # Componentes reutilizáveis (CityTag, Money, etc.)
│   ├── Chart.jsx         # Gráfico SVG sem biblioteca
│   └── ItemPanel.jsx     # Painel de preços + modal
└── pages/
    ├── Flip.jsx
    ├── Craft.jsx
    ├── Refino.jsx
    ├── MercadoNegro.jsx
    ├── Cozinha.jsx
    ├── Fazenda.jsx
    ├── Transmutacao.jsx
    ├── Aprimoramento.jsx
    ├── TopItems.jsx
    ├── Compras.jsx
    ├── Ledger.jsx
    ├── Trabalhadores.jsx
    ├── Gold.jsx
    ├── Utilitarios.jsx
    ├── Item.jsx
    ├── Cliente.jsx
    └── Ajustes.jsx
```

---

## Limites importantes

- **Preços dependem de jogadores** com o [Albion Data Client](https://www.albion-online-data.com/client) instalado. Itens pouco negociados podem ter preços velhos — o site mostra a idade de cada preço e ignora os mais velhos que o limite configurado em Ajustes (24h padrão).
- **Limite da API:** ~180 requisições/minuto por pessoa. O site faz até 4 em paralelo e mantém cache de 3 minutos.
- **Alertas de compra** funcionam apenas com o site aberto em alguma aba.
- **Dados locais:** tudo que o usuário configura (ajustes, lista de compras, trades, filtros) fica salvo no navegador via `localStorage`.

---

> Site de fã, sem ligação com a Sandbox Interactive GmbH.  
> Preços: [Albion Online Data Project](https://www.albion-online-data.com/) · Receitas e nomes: [ao-data/ao-bin-dumps](https://github.com/ao-data/ao-bin-dumps)
