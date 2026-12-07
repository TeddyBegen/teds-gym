import { useEffect, useState } from 'react';
import { db, uid, type Exercise } from '../lib/db';
import { MUSCLE_GROUPS } from '../lib/seed';
import { Sheet } from './Sheet';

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

  useEffect(() => {
    if (!open) return;
    setName(exercise?.name ?? '');
    setMuscle(exercise?.muscle ?? 'Chest');
    setEquipment(exercise?.equipment ?? '');
    setNotes(exercise?.notes ?? '');
  }, [open, exercise]);

  async function save() {
    const data = { name: name.trim(), muscle, equipment: equipment || undefined, notes: notes.trim() || undefined };
    if (!data.name) return;
    let id = exercise?.id;
    if (id) await db.exercises.update(id, data);
    else {
      id = uid();
      await db.exercises.add({ id, ...data, videos: [], createdAt: Date.now() });
    }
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
        <button className="btn btn-accent btn-block" onClick={save} disabled={!name.trim()}>
          Save
        </button>
      </div>
    </Sheet>
  );
}
