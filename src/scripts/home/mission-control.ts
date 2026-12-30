import { instrumentDisplay } from './instrument-display';
import type { Discovery } from './discovery';
import type { EarthUnit } from './earth';
import type { Ship } from './fleet';

export const shipName = (id: number) => 'IM–' + String(id).padStart(3, '0');
export function phase(ship?: Ship) {
  if (!ship) return 'Ready';
  return { launch: 'Ascending', survey: 'Outbound', return: 'Returning' }[ship.phase];
}

export function missionControl(dialog: HTMLDialogElement, world: Discovery, refresh: () => void) {
  const fleet = world.fleet;
  const display = instrumentDisplay(dialog.querySelector('[data-display]')!, fleet);
  const readout = (name: string) => dialog.querySelector<HTMLElement>('[data-' + name + ']')!;
  const trace = dialog.querySelector<SVGPathElement>('[data-trace]')!;
  const mode = dialog.querySelector<HTMLInputElement>('[data-auto]')!;
  const launch = readout('launch');
  const status = readout('message');
  const guidance = readout('guidance');
  const source = readout('source');
  const fields = ['active-count', 'arrivals', 'completed', 'lead', 'state', 'thrust', 'speed'].map(readout);
  const history: number[] = [];
  let previous = 0;
  let noteUntil = 0;

  function message(text: string) {
    status.textContent = text;
    noteUntil = performance.now() + 3200;
    world.save();
    refresh();
  }
  mode.onchange = () => {
    fleet.autoLaunch = mode.checked;
    message(
      mode.checked
        ? 'Launches resume when the corridor clears.'
        : 'Manual launch enabled. Ships in flight will return home.',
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
      world.selected = fleet.ships.at(-1)!.id;
      message(shipName(world.selected) + ' cleared for launch from the hillside hangar.');
    }
  };

  return (units: EarthUnit[], paused: boolean) => {
    const lead = fleet.ships.find((s) => s.id === world.selected);
    if (world.selected !== previous) {
      history.length = 0;
      previous = world.selected;
    }
    if (lead && !paused) history.push(lead.thrust);
    if (history.length > 90) history.shift();
    const sensor = units.find((u) => u.id === world.sensor)!;
    display(world.clock.seconds, units, sensor.id);
    mode.checked = fleet.autoLaunch;
    source.textContent =
      sensor.id + ' · ' + sensor.latest + ' · ' + sensor.observations.toLocaleString('en-US') + ' scans';
    guidance.textContent = paused ? 'Paused' : 'Online';
    const values = [
      fleet.ships.length,
      fleet.arrivals,
      fleet.completed,
      shipName(world.selected),
      lead?.avoiding ? 'Avoiding traffic' : phase(lead),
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
          ? 'TheMachine dispatches ready ships when the corridor clears.'
          : 'Automatic launches are off. TheMachine guides ships in flight.';
      if (status.textContent !== info) status.textContent = info;
    }
  };
}
