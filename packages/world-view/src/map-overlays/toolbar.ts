import { messages } from '@open-northland/i18n';
import { button, element, setAttribute, setDisabled, setTip } from '@open-northland/ui/parts/dom';

export type MapOverlay = 'signposts';

/** Session-local view state; overlays never enter a save or simulation command. */
export interface MapOverlayControls {
  active: MapOverlay | null;
  /** The forbidden zone brush; absent, the toolbar has no button for it. */
  readonly zoneBrush?: {
    /** Whether the player gives orders, so may paint. */
    readonly available: () => boolean;
    readonly held: () => boolean;
    readonly toggle: () => void;
    /** The key that takes it up, as the keyboard names it; null while unbound. */
    readonly key: () => string | null;
  };
}

export function createMapOverlayToolbar(parent: HTMLElement, state: MapOverlayControls) {
  const copy = messages().hud.mapOverlays;
  const root = element('div', 'on-map-overlays');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', copy.label);
  const toggle = button('on-minimap-chrome__button on-map-overlays__toggle');
  toggle.setAttribute('aria-label', copy.signposts);
  toggle.innerHTML =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 18V2M6 3h9l-2 3 2 3H6M6 10H2l2 3-2 3h4"/></svg>';
  let hasSeat = true;
  const refresh = (): void => {
    const active = hasSeat && state.active === 'signposts';
    setAttribute(toggle, 'aria-pressed', String(active));
    setDisabled(toggle, !hasSeat);
    setTip(toggle, hasSeat ? copy.tip : copy.noSeat);
  };
  toggle.addEventListener('click', () => {
    if (!hasSeat) return;
    state.active = state.active === 'signposts' ? null : 'signposts';
    refresh();
  });
  root.append(toggle);
  const { zoneBrush } = state;
  const zone = zoneBrush === undefined ? null : button('on-minimap-chrome__button on-map-overlays__toggle');
  if (zone !== null && zoneBrush !== undefined) {
    zone.setAttribute('aria-label', copy.forbiddenZone);
    zone.innerHTML =
      '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.2"/><path d="M4.9 15.1 15.1 4.9"/></svg>';
    zone.addEventListener('click', () => {
      if (zoneBrush.available()) zoneBrush.toggle();
      refreshZone();
    });
    root.append(zone);
  }
  function refreshZone(): void {
    if (zone === null || zoneBrush === undefined) return;
    const available = zoneBrush.available();
    setAttribute(zone, 'aria-pressed', String(available && zoneBrush.held()));
    setDisabled(zone, !available);
    const key = zoneBrush.key();
    const tip = key === null ? copy.forbiddenZoneTip : `${copy.forbiddenZoneTip} · ${key}`;
    setTip(zone, available ? tip : copy.forbiddenZoneNoSeat);
  }
  parent.append(root);
  refresh();
  refreshZone();
  return {
    update(seated: boolean): void {
      hasSeat = seated;
      refresh();
    },
    /** Per frame: the brush is put down by Esc and by other tools too. */
    refreshZone,
  };
}
