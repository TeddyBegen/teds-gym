import { useEffect, useState } from 'react';
import { db, uid, type Exercise } from '../lib/db';
import { MUSCLE_GROUPS } from '../lib/seed';
import { Sheet } from './Sheet';
import { NumInput } from './NumInput';
import { useSettings } from '../lib/settings';
import { DEFAULT_REP_MAX, DEFAULT_REP_MIN, defaultIncrement } from '../lib/progression';
import { defaultDims } from '../lib/variations';
import { VariationToggles } from './VariantPicker';
import { Icon } from './Icon';
import { confirmPause } from '../lib/fx';
import { Help } from './Help';

const EQUIPMENT = ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight', 'Kettlebell', 'Band', 'Other'];

export function ExerciseForm({
  open,
  onClose,
  exercise,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  exercise?: Exercise;
  onSaved?: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState('Chest');
  const [equipment, setEquipment] = useState('');
  const [notes, setNotes] = useState('');
  const [repMin, setRepMin] = useState<number | null>(null);
  const [repMax, setRepMax] = useState<number | null>(null);
  const [increment, setIncrement] = useState<number | null>(null);
  const [dims, setDims] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (open) setSaved(false);
  }, [open]);
  const { unit } = useSettings();

  useEffect(() => {
    if (!open) return;
    setName(exercise?.name ?? '');
    setMuscle(exercise?.muscle ?? 'Chest');
    setEquipment(exercise?.equipment ?? '');
    setNotes(exercise?.notes ?? '');
    setRepMin(exercise?.repMin ?? null);
    setRepMax(exercise?.repMax ?? null);
    setIncrement(exercise?.increment ?? null);
    setDims(exercise?.variationDims ?? null);
  }, [open, exercise]);

  async function save() {
    const data = {
      name: name.trim(),
      muscle,
      equipment: equipment || undefined,
      notes: notes.trim() || undefined,
      repMin: repMin || undefined,
      repMax: repMax || undefined,
      increment: increment || undefined,
      variationDims: dims ?? undefined,
    };
    if (!data.name || saved) return;
    setSaved(true);
    let id = exercise?.id;
    try {
      if (id) await db.exercises.update(id, data);
      else {
        id = uid();
        await db.exercises.add({ id, ...data, videos: [], createdAt: Date.now() });
      }
    } catch (e) {
      setSaved(false); // let them retry
      throw e;
    }
    await confirmPause();
    onClose();
    onSaved?.(id);
  }

  return (
    <Sheet open={open} onClose={onClose} title={exercise ? 'Edit exercise' : 'New exercise'}>
      <div className="form">
        <label>
          Name
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Incline Bench Press" />
        </label>
        <label>
          Muscle group
          <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
            {MUSCLE_GROUPS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Equipment
          <select value={equipment} onChange={(e) => setEquipment(e.target.value)}>
            <option value="">—</option>
            {EQUIPMENT.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Seat height, grip, cues…" />
        </label>
        <fieldset className="prog">
          <legend>
            Variations to track <Help>Pick what you log each session, like grip or attachment. Each variation keeps its own records.</Help>
          </legend>
          <VariationToggles
            value={dims}
            suggested={defaultDims({ name: name.trim(), muscle, equipment: equipment || undefined })}
            onChange={setDims}
          />
        </fieldset>
        <fieldset className="prog">
          <legend>
            Progression <Help>When you hit max reps on every set, the app suggests adding one step and going back to min reps.</Help>
          </legend>
          <div className="prog-grid">
            <label>
              Min reps
              <NumInput decimals={false} value={repMin} placeholder={String(DEFAULT_REP_MIN)} onCommit={setRepMin} />
            </label>
            <label>
              Max reps
              <NumInput decimals={false} value={repMax} placeholder={String(DEFAULT_REP_MAX)} onCommit={setRepMax} />
            </label>
            <label>
              Step ({unit})
              <NumInput value={increment} placeholder={String(defaultIncrement(equipment || undefined, unit))} onCommit={setIncrement} />
            </label>
          </div>
        </fieldset>
        <button className={`btn btn-accent btn-block ${saved ? 'confirmed' : ''}`} onClick={save} disabled={!name.trim()}>
          {saved ? <Icon name="check" size={22} /> : 'Save'}
        </button>
      </div>
    </Sheet>
  );
}
