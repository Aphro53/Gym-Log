import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { UserError } from '../data/errors.ts';
import { ExercisePicker } from './ExercisePicker.tsx';

/**
 * Questions for the user, asked from event handlers:
 *
 *   if (await ask.confirm({ … })) await deleteSession(id);
 *
 * Each uses a native <dialog>, which handles focus and the backdrop.
 */

interface Confirm {
  title: string;
  message?: ReactNode;
  action: string;
  danger?: boolean;
}

interface Choice<T extends string> {
  title: string;
  message?: ReactNode;
  options: Array<{ value: T; label: string; danger?: boolean }>;
}

interface TextQuestion {
  title: string;
  label: string;
  value?: string;
  note?: ReactNode;
  action: string;
  /** Throw a UserError to keep the dialog open and show the reason. */
  submit: (value: string) => Promise<unknown>;
}

interface ExerciseQuestion {
  title: string;
  note?: ReactNode;
  /** Exercises that cannot be picked because they are already there. */
  taken: string[];
}

type Dialog =
  | ({ type: 'confirm' } & Confirm)
  | ({ type: 'choose' } & Choice<string>)
  | ({ type: 'text' } & TextQuestion)
  | ({ type: 'exercise' } & ExerciseQuestion);

type Open = { dialog: Dialog; id: number; resolve: (answer: string | null) => void };

let open: Open | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function setOpen(next: Open | null): void {
  open = next;
  listeners.forEach((listener) => listener());
}

function show(dialog: Dialog): Promise<string | null> {
  open?.resolve(null);
  return new Promise((resolve) => setOpen({ dialog, id: nextId++, resolve }));
}

function answer(value: string | null): void {
  const answered = open;
  setOpen(null);
  answered?.resolve(value);
}

export const ask = {
  confirm: async (question: Confirm): Promise<boolean> => (await show({ type: 'confirm', ...question })) !== null,
  choose: async <T extends string>(question: Choice<T>): Promise<T | null> =>
    (await show({ type: 'choose', ...question })) as T | null,
  text: async (question: TextQuestion): Promise<boolean> => (await show({ type: 'text', ...question })) !== null,
  /** Resolves to an exercise id. New exercises are created on the way. */
  exercise: (question: ExerciseQuestion): Promise<string | null> => show({ type: 'exercise', ...question }),
};

export function DialogHost() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open,
  );

  // Swiping back leaves the screen that asked, so its question goes too.
  useEffect(() => {
    const dismiss = (): void => answer(null);
    addEventListener('popstate', dismiss);
    return () => removeEventListener('popstate', dismiss);
  }, []);

  if (!current) return null;
  const { dialog, id } = current;
  switch (dialog.type) {
    case 'confirm':
      return <ConfirmSheet key={id} {...dialog} />;
    case 'choose':
      return <ChooseSheet key={id} {...dialog} />;
    case 'text':
      return <TextSheet key={id} {...dialog} />;
    case 'exercise':
      return (
        <Sheet key={id} title={dialog.title} note={dialog.note} tall>
          <ExercisePicker taken={dialog.taken} onPick={answer} />
          <div className="sheet-actions">
            <button type="button" className="button" onClick={() => answer(null)}>
              Cancel
            </button>
          </div>
        </Sheet>
      );
  }
}

interface SheetProps {
  title: string;
  note?: ReactNode;
  /** Sheets with a text field sit near the top, clear of the keyboard. */
  high?: boolean;
  /** Fills most of the screen, for long lists. */
  tall?: boolean;
  children: ReactNode;
}

function Sheet({ title, note, high, tall, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    // Start at the text field if that is the point of the dialog. Otherwise the
    // heading, rather than whichever button happens to come first.
    (dialog.querySelector<HTMLElement>('form input') ?? heading.current)?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`sheet${high ? ' sheet-high' : ''}${tall ? ' sheet-tall' : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        answer(null);
      }}
      onClick={(event) => {
        // The dialog element itself is only hit on the backdrop.
        if (event.target === event.currentTarget) answer(null);
      }}
    >
      <div className="sheet-body">
        <h2 id={titleId} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {note && <div className="sheet-note">{note}</div>}
        {children}
      </div>
    </dialog>
  );
}

function ConfirmSheet({ title, message, action, danger }: Confirm) {
  return (
    <Sheet title={title} note={message}>
      <div className="sheet-actions">
        <button type="button" className="button" onClick={() => answer(null)}>
          Cancel
        </button>
        <button type="button" className={`button ${danger ? 'button-danger' : 'button-main'}`} onClick={() => answer('yes')}>
          {action}
        </button>
      </div>
    </Sheet>
  );
}

function ChooseSheet({ title, message, options }: Choice<string>) {
  return (
    <Sheet title={title} note={message}>
      <div className="sheet-options">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`button${option.danger ? ' button-danger-text' : ''}`}
            onClick={() => answer(option.value)}
          >
            {option.label}
          </button>
        ))}
        <button type="button" className="button button-quiet" onClick={() => answer(null)}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

function TextSheet({ title, label, value = '', note, action, submit }: TextQuestion) {
  const [text, setText] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const fieldId = useId();
  const problemId = useId();

  return (
    <Sheet title={title} note={note} high>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            await submit(text);
            answer('yes');
          } catch (error) {
            if (!(error instanceof UserError)) console.error(error);
            setProblem(error instanceof UserError ? error.message : 'That did not save. Try again.');
          }
        }}
      >
        <label className="field-label" htmlFor={fieldId}>
          {label}
        </label>
        <input
          id={fieldId}
          className="field"
          type="text"
          value={text}
          maxLength={80}
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="done"
          aria-invalid={problem !== null}
          aria-describedby={problem ? problemId : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
        />
        {problem && (
          <p className="field-problem" id={problemId} role="alert">
            {problem}
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" className="button" onClick={() => answer(null)}>
            Cancel
          </button>
          <button type="submit" className="button button-main">
            {action}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
