import { SERVERS } from '../lib/constants';
import { useSettings } from '../lib/settings';
import { Field, Segmented } from '../components/ui';

const P = ({ label, k, hint, step = 0.5 }) => {
  const { s, set } = useSettings();
  return (
    <Field label={label} hint={hint}>
      <span className="suffix">
        <input type="number" step={step} min="0" value={+(s[k] * 100).toFixed(2)} onChange={(e) => set({ [k]: (+e.target.value || 0) / 100 })} />
        <i>%</i>
      </span>
    </Field>
  );
};

export default function Ajustes() {
  const { s, set, reset } = useSettings();
  return (
    <section className="page narrow-page">
      <header className="page-head">
        <h1>Ajustes</h1>
        <p>Valem para todas as ferramentas e ficam salvos neste navegador.</p>
      </header>
      <div className="panel">
        <h3>Conta</h3>
        <div className="filters-grid">
          <Field label="Servidor"><Segmented value={s.server} onChange={(v) => set({ server: v })} options={SERVERS.map((x) => [x.id, x.label])} /></Field>
          <Field label="Premium"><Segmented value={s.premium ? 'sim' : 'nao'} onChange={(v) => set({ premium: v === 'sim' })} options={[['sim', 'Tenho premium'], ['nao', 'Sem premium']]} /></Field>
        </div>
      </div>
      <div className="panel">
        <h3>Taxas do mercado</h3>
        <div className="filters-grid">
          <P label="Imposto de venda com premium" k="taxPremium" />
          <P label="Imposto de venda sem premium" k="taxFree" />
          <P label="Setup de ordem (compra ou venda)" k="setup" />
        </div>
        <p className="muted small">Venda direta paga só o imposto. Ordem de venda paga imposto + setup. Ordem de compra paga o setup ao criar.</p>
      </div>
      <div className="panel">
        <h3>Craft e refino</h3>
        <div className="filters-grid">
          <Field label="Taxa da estação" hint="Silver por 100 de nutrição">
            <input type="number" min="0" step="10" value={s.stationFee} onChange={(e) => set({ stationFee: +e.target.value || 0 })} />
          </Field>
          <P label="Bônus de produção base" k="rrBase" hint="Cidades reais" />
          <P label="Bônus de refino na cidade especialista" k="rrRefine" />
          <P label="Bônus de craft na cidade especialista" k="rrCraft" />
          <P label="Bônus do foco" k="rrFocus" />
        </div>
        <p className="muted small">Retorno de recursos = 1 − 1 ÷ (1 + soma dos bônus). Ex.: refino na cidade certa com foco: 1 − 1/2,17 = 53,9%.</p>
      </div>
      <div className="panel">
        <h3>Dados</h3>
        <div className="filters-grid">
          <Field label="Ignorar preços mais velhos que" hint="Os preços vêm de jogadores; preço velho engana">
            <span className="suffix"><input type="number" min="1" value={s.maxAge} onChange={(e) => set({ maxAge: +e.target.value || 1 })} /><i>horas</i></span>
          </Field>
        </div>
      </div>
      <button type="button" className="btn ghost" onClick={reset}>Voltar aos valores padrão</button>
    </section>
  );
}
