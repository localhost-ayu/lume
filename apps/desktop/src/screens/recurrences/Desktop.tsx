import {
  addDays,
  daysBetween,
  formatMoney,
  historyHeights,
  parseMoney,
  type RecurrenceCandidate,
} from '@lume/core';
import type { Recurrence } from '@lume/db';
import {
  Money,
  useAccounts,
  useRecurrenceMonth,
  useSettings,
  type RecurrenceEntry,
  type Undo,
  useDelayedFlag,
} from '@lume/ui';
import { useState, type KeyboardEvent } from 'react';
import { dayOfMonth, formatDate, formatMonthName } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';
import { SubscriptionRadar } from './SubscriptionRadar';
import { RecurrenceDial, type DialDot, type DialTone } from './RecurrenceDial';

type RowAction = {
  label: string;
  primary?: boolean;
  run: () => Promise<Undo | unknown>;
  toast: string;
};

type Row = {
  id: string;
  day: number;
  name: string;
  note: string;
  attention: boolean;
  tone: DialTone | 'paused';
  history: number[];
  amountCents: number;
  actions: RowAction[];
  editable: Recurrence | null;
};

type Group = { key: string; tone: DialTone | 'paused'; title: string; rows: Row[] };

const monthDays = Array.from({ length: 31 }, (_, index) => index + 1);

function stateTone(entry: RecurrenceEntry): DialTone {
  if (entry.state === 'came') {
    return 'came';
  }
  return entry.state === 'changed' || entry.state === 'overdue' ? 'attention' : 'expected';
}

function EditForm({
  recurrence,
  onSave,
  onCancel,
}: {
  recurrence: Recurrence;
  onSave: (edit: { name: string; amountCents: number; day: number | null }) => void;
  onCancel: () => void;
}) {
  const { t, settings } = useSettings();
  const [amount, setAmount] = useState(
    formatMoney(Math.abs(recurrence.expectedAmountCents), { locale: settings.locale }).replace(
      /^[^\d]+/,
      '',
    ),
  );
  const [day, setDay] = useState(Number(dayOfMonth(recurrence.nextExpectedOn)));
  const [name, setName] = useState(recurrence.description);
  const parsed = parseMoney(amount);
  const sign = Math.sign(recurrence.expectedAmountCents) || -1;
  return (
    <form
      className="rec-edit"
      onSubmit={(event) => {
        event.preventDefault();
        if (parsed !== null && parsed !== 0) {
          onSave({
            name,
            amountCents: Math.abs(parsed) * sign,
            day: recurrence.cadence === 'monthly' ? day : null,
          });
        }
      }}
    >
      <label className="rec-edit-name">
        <span className="muted">{t('recurrences.edit.name')}</span>
        <input
          className="input"
          value={name}
          maxLength={80}
          placeholder={recurrence.description}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </label>
      <label>
        <span className="muted">{t('recurrences.edit.amount')}</span>
        <input
          className="input money"
          inputMode="decimal"
          value={amount}
          aria-invalid={parsed === null || undefined}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      {recurrence.cadence === 'monthly' && (
        <label>
          <span className="muted">{t('recurrences.edit.day')}</span>
          <select
            className="select"
            value={day}
            onChange={(event) => setDay(Number(event.target.value))}
          >
            {monthDays.map((option) => (
              <option key={option} value={option}>
                {t('recurrences.onDay', { day: option })}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="rec-actions">
        <button className="button" data-variant="ink" type="submit" disabled={parsed === null}>
          {t('editor.save')}
        </button>
        <button className="button" data-variant="ghost-border" type="button" onClick={onCancel}>
          {t('themeEditor.cancel')}
        </button>
      </div>
    </form>
  );
}

export function RecurrencesDesktop({ onBack }: { onBack: () => void }) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const month = useRecurrenceMonth();
  const slow = useDelayedFlag(month.loading);
  const { data: accounts = [] } = useAccounts();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const { range, today, actions } = month;
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(Math.abs(cents), { locale });
  const accountName = (id: string) => accounts.find((account) => account.id === id)?.name ?? '';
  const dayNumber = (date: string) => Number(dayOfMonth(date));

  async function perform(action: RowAction) {
    const undo = await action.run();
    setSelectedId(null);
    setEditingId(null);
    toast(
      typeof undo === 'function'
        ? { message: action.toast, action: { label: t('toast.undo'), run: undo as Undo } }
        : { message: action.toast },
    );
  }

  function upcomingNote(entry: RecurrenceEntry): string {
    const days = daysBetween(today, entry.date);
    const account = accountName(entry.recurrence.accountId);
    if (days <= 0) {
      return t('recurrences.note.today', { account });
    }
    if (days === 1) {
      return t('recurrences.note.tomorrow', { account });
    }
    return t('recurrences.note.inDays', { count: days, account });
  }

  function entryRow(entry: RecurrenceEntry): Row {
    const { recurrence } = entry;
    const name = recurrence.description;
    const base = {
      id: recurrence.id,
      day: dayNumber(entry.date),
      name,
      tone: stateTone(entry),
      attention: entry.state === 'changed' || entry.state === 'overdue',
      history: historyHeights(entry.history),
      amountCents: entry.amountCents,
      editable: null,
    };
    const editActions: RowAction[] = [
      {
        label: t('recurrences.action.edit'),
        run: async () => setEditingId(recurrence.id),
        toast: '',
      },
      {
        label: t('recurrences.pause'),
        run: () => actions.pause(recurrence),
        toast: t('recurrences.toast.paused', { name }),
      },
    ];
    switch (entry.state) {
      case 'came':
        return {
          ...base,
          note: t('recurrences.note.came', { day: dayNumber(entry.date) }),
          actions: editActions,
          editable: recurrence,
        };
      case 'changed':
        return {
          ...base,
          note: t('recurrences.note.changed', {
            from: money(recurrence.expectedAmountCents),
            to: money(entry.amountCents),
          }),
          actions: [
            {
              label: t('recurrences.action.adopt', { amount: money(entry.amountCents) }),
              primary: true,
              run: () => actions.resolveChange(entry, true),
              toast: t('recurrences.toast.adopted', { name, amount: money(entry.amountCents) }),
            },
            {
              label: t('recurrences.action.once'),
              run: () => actions.resolveChange(entry, false),
              toast: t('recurrences.toast.once', { name }),
            },
          ],
        };
      case 'overdue':
        return {
          ...base,
          note: t('recurrences.note.overdue', { date: formatDate(entry.date, locale) }),
          actions: [
            {
              label: t('recurrences.action.stillComing'),
              run: () => actions.stillComing(recurrence),
              toast: t('recurrences.toast.stillComing', { name }),
            },
            {
              label: t('recurrences.action.alreadyPaid'),
              primary: true,
              run: () => actions.alreadyPaid(recurrence),
              toast: t('recurrences.toast.paid', { name }),
            },
            {
              label: t('recurrences.action.stop'),
              run: () => actions.stopExpecting(recurrence),
              toast: t('recurrences.toast.stopped', { name }),
            },
          ],
        };
      case 'expected':
        return {
          ...base,
          note: upcomingNote(entry),
          actions: editActions,
          editable: recurrence,
        };
      case 'later':
        return {
          ...base,
          note: t('recurrences.note.later', {
            cadence: t(`cadence.${recurrence.cadence}`),
            date: formatDate(entry.date, locale),
          }),
          actions: editActions,
          editable: recurrence,
        };
    }
  }

  function candidateRow(candidate: RecurrenceCandidate): Row {
    const name = candidate.subscription ?? candidate.description;
    return {
      id: candidate.key,
      day: dayNumber(candidate.nextExpectedOn),
      name,
      note: candidate.subscription
        ? t('recurrences.note.subscription')
        : t('recurrences.note.suggestion', { count: candidate.transactionIds.length }),
      attention: false,
      tone: 'suggestion',
      history: [],
      amountCents: candidate.expectedAmountCents,
      editable: null,
      actions: [
        {
          label: t('recurrences.action.track'),
          primary: true,
          run: () => actions.track(candidate),
          toast: t('recurrences.toast.tracked', { name }),
        },
        {
          label: t('recurrences.action.ignore'),
          run: () => actions.ignore(candidate),
          toast: t('recurrences.toast.ignored', { name }),
        },
      ],
    };
  }

  function pausedRow(recurrence: Recurrence): Row {
    const name = recurrence.description;
    return {
      id: recurrence.id,
      day: dayNumber(recurrence.nextExpectedOn),
      name,
      note: t('recurrences.note.paused', { cadence: t(`cadence.${recurrence.cadence}`) }),
      attention: false,
      tone: 'paused',
      history: [],
      amountCents: recurrence.expectedAmountCents,
      editable: null,
      actions: [
        {
          label: t('recurrences.resume'),
          primary: true,
          run: () => actions.resume(recurrence),
          toast: t('recurrences.toast.resumed', { name }),
        },
        {
          label: t('recurrences.end'),
          run: () => actions.stopExpecting(recurrence),
          toast: t('recurrences.toast.stopped', { name }),
        },
      ],
    };
  }

  const byState = (...states: RecurrenceEntry['state'][]) =>
    month.entries.filter((entry) => states.includes(entry.state)).map(entryRow);
  const groups: Group[] = [
    {
      key: 'attention',
      tone: 'attention' as const,
      title: t('recurrences.group.attention'),
      rows: byState('overdue', 'changed'),
    },
    {
      key: 'coming',
      tone: 'expected' as const,
      title: t('recurrences.group.coming'),
      rows: byState('expected'),
    },
    {
      key: 'came',
      tone: 'came' as const,
      title: t('recurrences.group.came'),
      rows: byState('came'),
    },
    {
      key: 'suggestion',
      tone: 'suggestion' as const,
      title: t('recurrences.group.suggestion'),
      rows: month.candidates.map(candidateRow),
    },
    {
      key: 'later',
      tone: 'expected' as const,
      title: t('recurrences.group.later'),
      rows: byState('later'),
    },
    {
      key: 'paused',
      tone: 'paused' as const,
      title: t('recurrences.group.paused'),
      rows: month.paused.map(pausedRow),
    },
  ].filter((group) => group.rows.length > 0);
  const rows = groups.flatMap((group) => group.rows);
  const selected = rows.find((row) => row.id === selectedId) ?? null;

  const clampDay = (date: string) =>
    Math.min(month.totalDays - 1, Math.max(0, daysBetween(range.start, date)));
  const dots: DialDot[] = [
    ...month.entries
      .filter((entry) => entry.state !== 'later')
      .map((entry) => ({ entry, tone: stateTone(entry) }))
      .map(({ entry, tone }) => ({
        id: entry.recurrence.id,
        dayIndex: clampDay(entry.date),
        initial: entry.recurrence.description.charAt(0).toUpperCase(),
        label: t('recurrences.dot', {
          name: entry.recurrence.description,
          day: dayNumber(entry.date),
          state: t(`recurrences.legend.${tone}`),
        }),
        tone,
      })),
    ...month.candidates
      .filter((candidate) => candidate.nextExpectedOn < range.end)
      .map((candidate) => {
        const name = candidate.subscription ?? candidate.description;
        return {
          id: candidate.key,
          dayIndex: clampDay(candidate.nextExpectedOn),
          initial: name.charAt(0).toUpperCase(),
          label: t('recurrences.dot', {
            name,
            day: dayNumber(candidate.nextExpectedOn),
            state: t('recurrences.legend.suggestion'),
          }),
          tone: 'suggestion' as const,
        };
      }),
  ];

  const monthName = formatMonthName(range.start, locale);
  const { committedCents, paidCents } = month.commitment;
  const dayLabels = [0, 7, 14, 21].map((dayIndex) => ({
    dayIndex,
    text: String(dayNumber(addDays(range.start, dayIndex))),
  }));

  function moveFocus(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      setSelectedId(null);
      setEditingId(null);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.rec-row')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }

  const pick = (id: string) => {
    setEditingId(null);
    setSelectedId((current) => (current === id ? null : id));
  };

  const empty = !month.loading && rows.length === 0;

  return (
    <div className="page recurrences">
      <header className="screen-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.home')}
            </button>{' '}
            / {t('recurrences.title')}
          </p>
          <h1 className="screen-heading">{t('recurrences.heading')}</h1>
        </div>
        <p className="muted screen-lede">{t('recurrences.lede')}</p>
      </header>

      {month.error ? (
        <p className="muted">{t('recurrences.error')}</p>
      ) : slow ? (
        <ListSkeleton rows={5} height={56} />
      ) : empty ? (
        <div className="panel empty">
          <p>{t('recurrences.empty')}</p>
        </div>
      ) : (
        <div className="rec-layout">
          <section className="rec-dial" aria-label={t('recurrences.dialLabel')}>
            <RecurrenceDial
              totalDays={month.totalDays}
              todayIndex={month.todayIndex}
              dots={dots}
              selectedId={selectedId}
              onPick={pick}
              dayLabels={dayLabels}
            >
              {selected ? (
                <>
                  <span className="muted">
                    {t('recurrences.selectedKicker', { name: selected.name, day: selected.day })}
                  </span>
                  <Money cents={selected.amountCents} className="dial-big" signed />
                  <span className="muted dial-sub">{selected.note}</span>
                </>
              ) : (
                <>
                  <span className="muted">{t('recurrences.committed', { month: monthName })}</span>
                  <span className="dial-big money">{money(committedCents)}</span>
                  <span className="muted dial-sub">
                    {t('recurrences.paidLeft', {
                      paid: money(paidCents),
                      left: money(committedCents - paidCents),
                    })}
                  </span>
                </>
              )}
            </RecurrenceDial>
            <ul className="rec-legend muted">
              {(['came', 'expected', 'attention'] as const).map((tone) => (
                <li key={tone}>
                  <span className="rec-swatch" data-tone={tone} />
                  {t(`recurrences.legend.${tone}`)}
                </li>
              ))}
              <li>
                <span className="rec-swatch" data-tone="today" />
                {t('recurrences.legend.today', { day: dayNumber(today) })}
              </li>
            </ul>
            <SubscriptionRadar radar={month.radar} />
          </section>

          <section
            className="rec-groups"
            aria-label={t('recurrences.listLabel')}
            onKeyDown={moveFocus}
          >
            {groups.map((group) => (
              <div key={group.key}>
                <h2 className="rec-group-title">
                  <span className="rec-swatch" data-tone={group.tone} />
                  {group.title}
                </h2>
                <ul className="rec-list">
                  {group.rows.map((row) => {
                    const open = row.id === selectedId;
                    const lastTone = row.attention ? 'attention' : row.tone;
                    return (
                      <li key={row.id} data-open={open || undefined}>
                        <button
                          type="button"
                          className="rec-row"
                          aria-pressed={open}
                          aria-expanded={open}
                          onClick={() => pick(row.id)}
                        >
                          <span className="rec-day">{row.day}</span>
                          <span className="rec-text">
                            <span>{row.name}</span>
                            <span className="rec-note" data-attention={row.attention || undefined}>
                              {row.note}
                            </span>
                          </span>
                          {row.history.length > 0 && (
                            <span className="rec-history" aria-hidden="true">
                              {row.history.map((height, index) => (
                                <span
                                  key={index}
                                  data-empty={height === 0 || undefined}
                                  data-tone={
                                    index === row.history.length - 1 ? lastTone : undefined
                                  }
                                  style={{ height: `${Math.max(8, height)}%` }}
                                />
                              ))}
                            </span>
                          )}
                          <Money cents={row.amountCents} className="rec-amount" signed />
                        </button>
                        {open && editingId === row.id && row.editable ? (
                          <EditForm
                            recurrence={row.editable}
                            onCancel={() => setEditingId(null)}
                            onSave={(edit) =>
                              void perform({
                                label: '',
                                run: () => actions.edit(row.editable as Recurrence, edit),
                                toast: t('recurrences.toast.edited', {
                                  name: edit.name.trim() || row.name,
                                }),
                              })
                            }
                          />
                        ) : (
                          open && (
                            <div className="rec-actions">
                              {row.actions.map((action) => (
                                <button
                                  key={action.label}
                                  type="button"
                                  className="button"
                                  data-variant={action.primary ? 'ink' : 'ghost-border'}
                                  onClick={() =>
                                    action.toast ? void perform(action) : void action.run()
                                  }
                                >
                                  {action.label}
                                </button>
                              ))}
                            </div>
                          )
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
