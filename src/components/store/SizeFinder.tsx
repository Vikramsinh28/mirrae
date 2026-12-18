'use client';

import { useEffect, useRef, useState } from 'react';

import { FITS, parseMeasure, recommendSize, type Fit, type SizeAdvice, type SizeChart } from '@/lib/store/size';

import styles from './StoreFront.module.css';

interface SizeFinderProps {
  chart: SizeChart;
  onPick: (size: string) => void;
  onClose: () => void;
}

const FIT_LABELS: Record<Fit, string> = { tight: 'Snug', regular: 'Regular', loose: 'Loose' };

function adviceText(advice: SizeAdvice): string {
  if (!advice.ok) {
    return advice.reason === 'TOO_BIG'
      ? 'None of these sizes look right for you. Message the shop, they may be able to help.'
      : 'Add your chest or waist (or weight) so we can suggest a size.';
  }
  return advice.basis === 'weight'
    ? 'A rough guess from your weight. For a better answer add your chest or waist.'
    : 'Based on your measurements. Fits can differ a little between pieces.';
}

export function SizeFinder({ chart, onPick, onClose }: SizeFinderProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState({ chest: '', waist: '', weight: '' });
  const [fit, setFit] = useState<Fit>('regular');
  const [advice, setAdvice] = useState<SizeAdvice | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // A native modal dialog keeps the keyboard inside it and closes on Escape.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  // Only ask for numbers the chart can use.
  const fields = [
    { name: 'chest' as const, label: `Chest (${chart.unit})` },
    { name: 'waist' as const, label: `Waist (${chart.unit})` },
    { name: 'weight' as const, label: 'Weight (kg)' },
  ].filter(field => chart.rows.some(row => row[field.name] !== null));

  const clearResult = () => {
    setAdvice(null);
    setProblem(null);
  };

  // Closing the dialog itself (not just removing it) puts focus back on "Find my size".
  const close = () => dialog.current?.close();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const read = fields.map(field => ({ ...field, value: parseMeasure(values[field.name]) }));
    const unreadable = read.find(field => field.value === null);
    if (unreadable) {
      setAdvice(null);
      setProblem(`Write ${unreadable.label} as a number only, for example 38 or 38.5.`);
      return;
    }
    setProblem(null);
    setAdvice(recommendSize(chart, { ...Object.fromEntries(read.map(field => [field.name, field.value])), fit }));
  };

  return (
    <dialog ref={dialog} className={styles.sizeDialog} onClose={onClose} aria-labelledby="size-title">
      <div className={styles.sizeHead}>
        <h2 id="size-title">Find my size</h2>
        <button type="button" className={styles.round} aria-label="Close" onClick={close}>
          ×
        </button>
      </div>
      <form onSubmit={handleSubmit}>
        <div className={styles.sizeFields}>
          {fields.map(field => (
            <label key={field.name}>
              {field.label}
              <input
                inputMode="decimal"
                value={values[field.name]}
                onChange={event => {
                  setValues(current => ({ ...current, [field.name]: event.target.value }));
                  clearResult();
                }}
              />
            </label>
          ))}
        </div>
        <div className={styles.sizeFits} role="group" aria-label="How do you like it?">
          {FITS.map(option => (
            <button
              key={option}
              type="button"
              className={styles.chip}
              aria-pressed={option === fit}
              onClick={() => {
                setFit(option);
                clearResult();
              }}
            >
              {FIT_LABELS[option]}
            </button>
          ))}
        </div>
        <button type="submit" className={styles.sizeGo}>Show my size</button>
      </form>

      <div role="status">
        {problem && <p className={styles.sizeResult}>{problem}</p>}
        {advice && (
          <div className={styles.sizeResult}>
            {advice.ok && <strong>{advice.size}</strong>}
            <p>{adviceText(advice)}</p>
            {advice.ok && (
              <button type="button" className={styles.sizeGo} onClick={() => {
                  close();
                  onPick(advice.size);
                }}
              >
                Use size {advice.size}
              </button>
            )}
          </div>
        )}
      </div>
      <p className={styles.sizeFine}>Your numbers stay on your phone. They are not saved or sent.</p>
    </dialog>
  );
}
