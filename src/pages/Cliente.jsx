export default function Cliente() {
  return (
    <section className="page">
      <header className="page-head">
        <h1>Albion Data Client</h1>
        <p>
          Os preços deste site vêm de jogadores como você. O <strong>Albion Data Client</strong> roda em
          segundo plano enquanto você joga e envia os preços do mercado para o banco de dados coletivo —
          sem custo, sem risco de ban, sem interferir no jogo.
        </p>
      </header>

      {/* Como funciona */}
      <div className="panel">
        <h2>Como funciona</h2>
        <p className="muted" style={{ marginBottom: 20 }}>
          O cliente lê os pacotes de rede do Albion Online (somente leitura — nunca envia nada ao jogo).
          Ao abrir uma banca de mercado, os preços são capturados e publicados em segundos para todos.
        </p>
        <div className="how-steps">
          <div className="how-step">
            <div className="how-num">1</div>
            <div className="how-body">
              <strong>Baixe o cliente</strong>
              <p className="muted small">Instale o app oficial do Albion Online Data Project para Windows, macOS ou Linux.</p>
              <a className="btn primary how-btn" href="https://www.albion-online-data.com/client" target="_blank" rel="noreferrer">
                Baixar o cliente →
              </a>
            </div>
          </div>
          <div className="how-step">
            <div className="how-num">2</div>
            <div className="how-body">
              <strong>Instale e abra</strong>
              <p className="muted small">Execute o instalador normalmente. O cliente fica na bandeja do sistema — sem janela grande, sem interferir no jogo.</p>
            </div>
          </div>
          <div className="how-step">
            <div className="how-num">3</div>
            <div className="how-body">
              <strong>Escolha o servidor</strong>
              <p className="muted small">Na primeira execução, selecione o servidor: <strong>Américas</strong>, <strong>Europa</strong> ou <strong>Ásia</strong> — o mesmo do seletor no topo desta página.</p>
            </div>
          </div>
          <div className="how-step">
            <div className="how-num">4</div>
            <div className="how-body">
              <strong>Jogue normalmente</strong>
              <p className="muted small">Abra bancas de mercado no jogo como sempre. Os preços são enviados automaticamente. Quanto mais bancas você visitar, mais dados frescos para todos.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Dicas */}
      <div className="panel">
        <h2>Dicas para manter os preços frescos</h2>
        <ul className="tip-list">
          <li>Visite as bancas das <strong>7 cidades principais</strong> (Caerleon, Bridgewatch, Fort Sterling, Lymhurst, Martlock, Thetford, Brecilien) — cada visita atualiza os preços daquela cidade.</li>
          <li>Abrir o <strong>Mercado Negro</strong> em Caerleon também envia dados (aparece como "Black Market" no site).</li>
          <li>Configure o cliente para <strong>iniciar com o Windows</strong> (opção nas configurações do app) para nunca esquecer de ligar.</li>
          <li>Os preços deste site ficam em cache por <strong>3 minutos</strong>. Use o botão <strong>↺ Atualizar</strong> no topo para forçar a busca de dados mais recentes.</li>
          <li>Preços com idade acima de <strong>24 horas</strong> (padrão em Ajustes) são ignorados nos cálculos de lucro — com o cliente ativo, isso raramente acontece nas cidades movimentadas.</li>
        </ul>
      </div>

      {/* O que a API oferece e como usamos */}
      <div className="panel">
        <h2>O que a API do projeto fornece</h2>
        <p className="muted" style={{ marginBottom: 16 }}>
          O Albion Online Data Project expõe três endpoints públicos. Este site usa todos eles:
        </p>
        <div className="table-wrap">
          <table className="data compact">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>O que retorna</th>
                <th>Usado aqui em</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>prices/{'{ids}'}.json</code></td>
                <td>Menor preço de venda e maior oferta de compra por cidade e qualidade, com data de cada dado</td>
                <td>Flip, Craft, Refino, Transmutação, Aprimoramento, Diários, Itens</td>
              </tr>
              <tr>
                <td><code>history/{'{ids}'}.json</code></td>
                <td>Histórico de preços médios e volume de trades por período (<code>time-scale</code> em horas)</td>
                <td>Top Items, vol/dia em Flip/Craft/Refino, gráficos em Itens</td>
              </tr>
              <tr>
                <td><code>gold.json</code></td>
                <td>Histórico do preço do Gold coin ao longo do tempo</td>
                <td>Página Gold</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>
          Base: <code>https://&#123;west|europe|east&#125;.albion-online-data.com/api/v2/stats/</code>
          {' '}— CORS liberado, chamadas direto do navegador, sem backend necessário.
        </p>
      </div>

      {/* Privacidade */}
      <div className="panel">
        <h2>Privacidade e segurança</h2>
        <ul className="tip-list">
          <li>O cliente é <strong>open-source</strong> — qualquer pessoa pode auditar o código no GitHub.</li>
          <li>Ele captura <strong>apenas dados de mercado</strong> (preços, itens, cidades). Nenhuma informação de conta, senha ou personagem é coletada.</li>
          <li>A Sandbox Interactive (desenvolvedora do Albion Online) <strong>permite o uso do cliente</strong> — ele só lê pacotes que o próprio jogo transmite na rede local.</li>
          <li>Não há risco de ban por usar o Albion Data Client.</li>
        </ul>
      </div>
    </section>
  );
}
