export interface ControlState {
  mass: number;
  dispersion: number;
  prismSpeed: number;
  diskSpeed: number;
  turbulence: number;
  glow: number;
  tilt: number;
  exposure: number;
  orbitSpeed: number;
  palette: number;
  quality: number;
  autoOrbit: boolean;
  lens: number;
  corona: number;
}

export const DEFAULT_CONTROLS: ControlState = {
  mass: 1.0,
  dispersion: 0.28,
  prismSpeed: 0.35,
  diskSpeed: 0.35,
  turbulence: 0.35,
  glow: 0.65,
  tilt: 0.18,
  exposure: 1.0,
  orbitSpeed: 0.18,
  palette: 0,
  quality: 2,
  autoOrbit: true,
  lens: 0.75,
  corona: 0.8,
};

export interface PanelApi {
  sync: (state: ControlState) => void;
}

type ChangeHandler = (key: keyof ControlState, value: number | boolean) => void;

interface Ref {
  key: keyof ControlState;
  input: HTMLInputElement | HTMLSelectElement;
  readout?: HTMLElement;
  fmt?: (v: number) => string;
}

export function buildPanel(
  scroll: HTMLElement,
  initial: ControlState,
  paletteNames: string[],
  onChange: ChangeHandler,
): PanelApi {
  const refs: Ref[] = [];

  const section = (title: string): HTMLElement => {
    const sec = document.createElement('div');
    sec.className = 'ctl-section';
    const h = document.createElement('div');
    h.className = 'ctl-section-title';
    h.textContent = title;
    sec.appendChild(h);
    scroll.appendChild(sec);
    return sec;
  };

  const slider = (
    parent: HTMLElement,
    key: keyof ControlState,
    label: string,
    min: number,
    max: number,
    step: number,
    fmt: (v: number) => string = (v) => v.toFixed(2),
  ): void => {
    const row = document.createElement('label');
    row.className = 'ctl-row';
    const head = document.createElement('div');
    head.className = 'ctl-head';
    const name = document.createElement('span');
    name.className = 'ctl-name';
    name.textContent = label;
    const val = document.createElement('span');
    val.className = 'ctl-val';
    val.textContent = fmt(initial[key] as number);
    head.append(name, val);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initial[key]);
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      val.textContent = fmt(v);
      onChange(key, v);
    });
    row.append(head, input);
    parent.appendChild(row);
    refs.push({ key, input, readout: val, fmt });
  };

  const toggle = (parent: HTMLElement, key: keyof ControlState, label: string): void => {
    const row = document.createElement('label');
    row.className = 'ctl-row toggle-row';
    const name = document.createElement('span');
    name.className = 'ctl-name';
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'ctl-toggle';
    input.checked = initial[key] as boolean;
    const track = document.createElement('span');
    track.className = 'toggle-track';
    input.addEventListener('change', () => onChange(key, input.checked));
    row.append(name, input, track);
    parent.appendChild(row);
    refs.push({ key, input });
  };

  const select = (
    parent: HTMLElement,
    key: keyof ControlState,
    label: string,
    options: string[],
  ): void => {
    const row = document.createElement('label');
    row.className = 'ctl-row';
    const head = document.createElement('div');
    head.className = 'ctl-head';
    const name = document.createElement('span');
    name.className = 'ctl-name';
    name.textContent = label;
    head.appendChild(name);
    const sel = document.createElement('select');
    sel.className = 'ctl-select';
    options.forEach((opt, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = opt;
      sel.appendChild(o);
    });
    sel.value = String(initial[key]);
    sel.addEventListener('change', () => onChange(key, parseInt(sel.value, 10)));
    row.append(head, sel);
    parent.appendChild(row);
    refs.push({ key, input: sel });
  };

  const sing = section('СИНГУЛЯРНОСТЬ');
  slider(sing, 'mass', 'МАССА · ГОРИЗОНТ', 0.4, 2.2, 0.01);
  slider(sing, 'lens', 'ГРАВИТАЦИОННАЯ ЛИНЗА', 0, 2, 0.01);
  slider(sing, 'corona', 'КОРОНА ЗАТМЕНИЯ', 0, 2, 0.01);
  slider(sing, 'tilt', 'НАКЛОН КОРОНЫ', 0, 1, 0.01);
  slider(sing, 'diskSpeed', 'СКОРОСТЬ КОРОНЫ', 0, 2, 0.01);
  slider(sing, 'turbulence', 'ТУРБУЛЕНТНОСТЬ', 0, 1, 0.01);

  const prism = section('ПРИЗМА');
  slider(prism, 'dispersion', 'ДИСПЕРСИЯ · СПЕКТР', 0, 1, 0.01);
  slider(prism, 'prismSpeed', 'ВРАЩЕНИЕ ПРИЗМЫ', 0, 2, 0.01);
  slider(prism, 'glow', 'СВЕЧЕНИЕ', 0, 2, 0.01);

  const light = section('СВЕТ');
  slider(light, 'exposure', 'ЭКСПОЗИЦИЯ', 0.5, 1.8, 0.01);
  select(light, 'palette', 'ПАЛИТРА', paletteNames);

  const view = section('НАБЛЮДЕНИЕ');
  toggle(view, 'autoOrbit', 'АВТО-ОРБИТА');
  slider(view, 'orbitSpeed', 'СКОРОСТЬ ОРБИТЫ', 0, 1, 0.01);
  select(view, 'quality', 'КАЧЕСТВО', ['НИЗКОЕ', 'СРЕДНЕЕ', 'ВЫСОКОЕ']);

  const sync = (state: ControlState): void => {
    for (const ref of refs) {
      const v = state[ref.key];
      if (ref.input instanceof HTMLInputElement && ref.input.type === 'checkbox') {
        ref.input.checked = v as boolean;
      } else {
        ref.input.value = String(v);
        if (ref.readout && ref.fmt) ref.readout.textContent = ref.fmt(v as number);
      }
    }
  };

  return { sync };
}