import { instrumentDisplay } from './instrument-display';
import type { Fleet } from './fleet';

export function missionControl(dialog: HTMLDialogElement, fleet: Fleet) {
  const display = instrumentDisplay(dialog.querySelector('[data-display]')!, fleet);
  const readout = (name: string) => dialog.querySelector<HTMLElement>('[data-' + name + ']')!;
  const trace = dialog.querySelector<SVGPathElement>('[data-trace]')!;
  const mode = dialog.querySelector<HTMLInputElement>('[data-auto]')!;
  const launch = readout('launch');
  const status = readout('message');
  const guidance = readout('guidance');
  const fields = ['active-count', 'arrivals', 'departures', 'lead', 'state', 'thrust', 'speed'].map(readout);
  const history: number[] = [];
  let last = -1,
    previousLead = 0;
  let noteUntil = 0;

  function message(text: string) {
    status.textContent = text;
    noteUntil = performance.now() + 3200;
  }
  mode.onchange = () => {
    fleet.autoLaunch = mode.checked;
    message(
      mode.checked
        ? 'Launches resume when the corridor clears.'
        : 'Manual launch enabled. Ships already in flight will continue.',
    );
  };
  launch.onclick = () => {
    if (!fleet.launch()) {
      message(
        fleet.ships.length >= fleet.capacity
          ? 'All flight slots are occupied.'
          : 'Waiting for the launch corridor to clear.',
      );
    } else {
      message('Ship ' + fleet.ships.at(-1)!.id + ' cleared for launch from the hillside hangar.');
    }
    update(last, guidance.textContent === 'Paused', true);
  };

  function update(time: number, paused: boolean, force = false) {
    const lead = fleet.ships[0];
    if ((lead?.id ?? 0) !== previousLead) {
      history.length = 0;
      previousLead = lead?.id ?? 0;
    }
    if (time - last >= 0.12) {
      if (lead) history.push(lead.thrust);
      if (history.length > 90) history.shift();
      last = time;
    } else if (!force) return;
    if (!dialog.hasAttribute('data-inside')) return;
    display(time);
    guidance.textContent = paused ? 'Paused' : 'Online';
    const values = [
      fleet.ships.length,
      fleet.arrivals,
      fleet.departures,
      lead ? 'Lead / IM–' + String(lead.id).padStart(3, '0') : 'No ships',
      !lead
        ? 'Standby'
        : lead.avoiding
          ? 'Avoiding traffic'
          : lead.phase === 'launch'
            ? 'Ascending'
            : lead.phase === 'exit'
              ? 'Outbound'
              : 'Surveying',
      lead ? Math.round(100 * lead.thrust) + '%' : '—',
      lead ? Math.hypot(lead.velocity.x, lead.velocity.y).toFixed(1) + ' u/s' : '—',
    ];
    fields.forEach((field, i) => {
      field.textContent = String(values[i]);
    });
    trace.setAttribute(
      'd',
      history
        .map(
          (value, i) =>
            (i ? 'L' : 'M') + (300 - (history.length - i - 1) * 3.35) + ' ' + (60 - 58 * value).toFixed(1),
        )
        .join(' '),
    );
    if (performance.now() > noteUntil) {
      const info = fleet.avoiding
        ? 'Avoidance active on ' + fleet.avoiding + (fleet.avoiding === 1 ? ' ship.' : ' ships.')
        : fleet.autoLaunch
          ? 'TheMachine launches a ship every four seconds when the corridor is clear.'
          : 'Automatic launches are off. TheMachine still guides ships in flight.';
      if (status.textContent !== info) status.textContent = info;
    }
  }
  return update;
}
