import { toIsoDate, type DateRange } from '@lume/core';
import {
  matchShortcut,
  previousFinancialMonth,
  useAccounts,
  useAutoSync,
  useBalanceReminders,
  useMissingDefaultCategories,
  useMonthNavigation,
  useSettings,
  useMonthStart,
} from '@lume/ui';
import { Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Accounts,
  Dashboard,
  Inbox,
  MonthClose,
  Plan,
  Profile,
  Recurrences,
  Reports,
  Review,
  Settings,
  Tags,
  Rules,
  Transfers,
  Backup,
  Sync,
  TransactionDetail,
  SearchScreen,
  Transactions,
} from '../screens';
import { BalanceStep } from '../screens/accounts/BalanceStep';
import { CommandPalette } from './CommandPalette';
import { Overlay } from './Overlay';
import { ImportDialog, type PickedFile } from './ImportDialog';
import { ProfileSwitcher } from './ProfileSwitcher';
import { QuickAdd } from './QuickAdd';
import { Rail } from './Rail';
import type { Screen } from './screen';
import { useProfileIndexSync } from '../data/profiles';
import { useUpdateCheck } from '../data/useUpdateCheck';

const acceptedFiles = '.csv,.ofx,.txt';

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))
  );
}

let nextFileId = 0;

async function readFile(file: File): Promise<PickedFile> {
  return { id: ++nextFileId, name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer.types.includes('Files');
}

export function Shell({ firstReview = null }: { firstReview?: string | null }) {
  const { t, settings } = useSettings();
  const monthStart = useMonthStart();
  useUpdateCheck();
  useProfileIndexSync();
  useMissingDefaultCategories();
  useAutoSync();
  const [screen, setScreenState] = useState<Screen>(firstReview ? 'review' : 'home');
  const [openTransactionId, setOpenTransactionId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  const [transactionsQuery, setTransactionsQuery] = useState('');
  const setScreen = useCallback((next: Screen) => {
    setOpenTransactionId(null);
    setTransactionsQuery('');
    setScreenState(next);
  }, []);
  const openSearch = useCallback((query: string) => {
    setSearchQuery(query);
    setScreenState('search');
  }, []);
  const openDetail = useCallback((id: string) => {
    setDetailId(id);
    setScreenState('detail');
  }, []);
  const [reviewBatchId, setReviewBatchId] = useState<string | null>(firstReview);
  const [closeRange, setCloseRange] = useState<DateRange | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profilesOpen, setProfilesOpen] = useState(false);
  const [pickedFile, setPickedFile] = useState<PickedFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const [balanceIds, setBalanceIds] = useState<string[] | null>(null);
  const [handledIds, setHandledIds] = useState<string[]>([]);
  const reminders = useBalanceReminders();
  const { data: accounts = [] } = useAccounts();
  const promptIds =
    screen !== 'home' || quickAddOpen || paletteOpen || profilesOpen || pickedFile
      ? []
      : reminders.prompt
          .map((reminder) => reminder.accountId)
          .filter((id) => !handledIds.includes(id));
  const openBalanceIds = balanceIds ?? promptIds;
  const balanceAccounts = accounts.filter((account) => openBalanceIds.includes(account.id));
  const closeBalances = () => {
    setHandledIds((current) => [...current, ...openBalanceIds]);
    setBalanceIds(null);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const month = useMonthNavigation();

  const importAccountRef = useRef<string | undefined>(undefined);
  const importInto = useCallback((accountId: string | undefined) => {
    importAccountRef.current = accountId;
    setPaletteOpen(false);
    setQuickAddOpen(false);
    fileInputRef.current?.click();
  }, []);
  const openImport = useCallback(() => importInto(undefined), [importInto]);

  const openReview = useCallback(
    (batchId: string) => {
      setReviewBatchId(batchId);
      setScreen('review');
    },
    [setScreen],
  );

  const openMonthClose = useCallback(
    (range?: DateRange) => {
      setPaletteOpen(false);
      setCloseRange(range ?? previousFinancialMonth(toIsoDate(new Date()), monthStart));
      setScreen('close');
    },
    [monthStart, setScreen],
  );

  const closeImport = useCallback(() => setPickedFile(null), []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.ctrlKey || event.metaKey;
      const action = matchShortcut(settings.shortcuts, event);
      if (action === 'palette') {
        event.preventDefault();
        setQuickAddOpen(false);
        setPaletteOpen((open) => !open);
      } else if (action === 'quickAdd') {
        event.preventDefault();
        setPaletteOpen(false);
        setQuickAddOpen(true);
      } else if (action === 'import') {
        event.preventDefault();
        openImport();
      } else if (action === 'switchProfile') {
        event.preventDefault();
        setPaletteOpen(false);
        setQuickAddOpen(false);
        setProfilesOpen(true);
      } else if (screen === 'home' && mod && event.key === 'Enter' && !isTyping(event.target)) {
        event.preventDefault();
        setScreen('inbox');
      } else if (screen === 'home' && !mod && !isTyping(event.target)) {
        if (event.key === '[') {
          month.previous();
        } else if (event.key === ']') {
          month.next();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, month, openImport, settings.shortcuts, setScreen]);

  return (
    <div
      className="app"
      onDragEnter={(event) => {
        if (hasFiles(event)) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragOver={(event) => {
        if (hasFiles(event)) {
          event.preventDefault();
        }
      }}
      onDragLeave={(event) => {
        if (event.relatedTarget === null) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) {
          void readFile(file).then(setPickedFile);
        }
      }}
    >
      <Rail screen={screen} onNavigate={setScreen} />
      <main className="main">
        {screen === 'home' && (
          <Dashboard
            month={month}
            onSeeAll={() => setScreen('transactions')}
            onQuickAdd={() => setQuickAddOpen(true)}
            onOpenPalette={() => setPaletteOpen(true)}
            onCloseMonth={openMonthClose}
            onOpenInbox={() => setScreen('inbox')}
            onBalances={setBalanceIds}
            onNavigate={setScreen}
          />
        )}
        {screen === 'transactions' && (
          <Transactions
            key={openTransactionId ?? `list:${transactionsQuery}`}
            initialEditingId={openTransactionId}
            initialQuery={transactionsQuery}
            onOpenTags={() => setScreen('tags')}
            onOpenTransfers={() => setScreen('transfers')}
            onOpenDetail={openDetail}
            onOpenSearch={() => openSearch('')}
            onQuickAdd={() => setQuickAddOpen(true)}
            onImport={openImport}
          />
        )}
        {screen === 'inbox' && (
          <Inbox
            onReview={openReview}
            onImport={openImport}
            onCloseMonth={openMonthClose}
            onBalances={setBalanceIds}
            onHome={() => setScreen('home')}
            onOpenTransaction={openDetail}
          />
        )}
        {screen === 'close' && closeRange && (
          <MonthClose
            key={closeRange.start}
            initialRange={closeRange}
            onBack={() => setScreen('home')}
            onSeeTransactions={() => setScreen('transactions')}
            onOpenInbox={() => setScreen('inbox')}
          />
        )}
        {screen === 'review' && reviewBatchId && (
          <Review
            key={reviewBatchId}
            batchId={reviewBatchId}
            onDone={() => setScreen('transactions')}
            onBack={() => setScreen('inbox')}
            onOpenBackups={() => setScreen('backup')}
          />
        )}
        {screen === 'recurrences' && <Recurrences onBack={() => setScreen('home')} />}
        {screen === 'plan' && <Plan onBack={() => setScreen('home')} />}
        {screen === 'profile' && (
          <Profile onBack={() => setScreen('home')} onOpenSettings={() => setScreen('settings')} />
        )}
        {screen === 'reports' && (
          <Reports onBack={() => setScreen('home')} onOpenSearch={openSearch} />
        )}
        {screen === 'accounts' && (
          <Accounts onBack={() => setScreen('settings')} onImport={importInto} />
        )}
        {screen === 'tags' && (
          <Tags
            onBack={() => setScreen('transactions')}
            onSeeTransactions={(query) => {
              setScreen('transactions');
              setTransactionsQuery(query);
            }}
          />
        )}
        {screen === 'rules' && <Rules onBack={() => setScreen('home')} />}
        {screen === 'transfers' && <Transfers onBack={() => setScreen('transactions')} />}
        {screen === 'backup' && <Backup onBack={() => setScreen('settings')} />}
        {screen === 'sync' && <Sync onBack={() => setScreen('settings')} />}
        {screen === 'search' && (
          <SearchScreen
            key={searchQuery ?? ''}
            initialQuery={searchQuery ?? ''}
            onBack={() => setScreen('transactions')}
            onOpenTransaction={openDetail}
          />
        )}
        {screen === 'detail' && detailId && (
          <TransactionDetail
            transactionId={detailId}
            onSelect={setDetailId}
            onBack={() => {
              setScreen('transactions');
              setOpenTransactionId(detailId);
            }}
            onSplit={() => setScreen('transfers')}
          />
        )}
        {screen === 'settings' && (
          <Settings
            onBack={() => setScreen('home')}
            onOpenRecurrences={() => setScreen('recurrences')}
            onOpenProfile={() => setScreen('profile')}
            onOpenAccounts={() => setScreen('accounts')}
            onOpenTags={() => setScreen('tags')}
            onOpenRules={() => setScreen('rules')}
            onOpenBackup={() => setScreen('backup')}
            onOpenSync={() => setScreen('sync')}
          />
        )}
      </main>
      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        accept={acceptedFiles}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            void readFile(file).then((picked) =>
              setPickedFile({
                ...picked,
                ...(importAccountRef.current ? { accountId: importAccountRef.current } : {}),
              }),
            );
          }
        }}
      />
      {dragging && (
        <div className="drop-zone" aria-hidden="true">
          <Upload size={28} strokeWidth={1.5} />
          {t('import.drop')}
        </div>
      )}
      {pickedFile && (
        <ImportDialog
          key={pickedFile.id}
          file={pickedFile}
          onClose={closeImport}
          onSeeTransactions={() => setScreen('transactions')}
          onStaged={openReview}
        />
      )}
      <QuickAdd open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <Overlay
        open={balanceAccounts.length > 0}
        onClose={() => {
          if (balanceIds === null) {
            void reminders.skip(openBalanceIds);
          }
          closeBalances();
        }}
        label={t('balanceStep.title')}
      >
        {balanceAccounts.length > 0 && (
          <BalanceStep
            key={openBalanceIds.join('|')}
            accounts={balanceAccounts}
            onClose={closeBalances}
          />
        )}
      </Overlay>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setScreen}
        onOpenTransaction={openDetail}
        onSearch={openSearch}
        onQuickAdd={() => setQuickAddOpen(true)}
        onImport={openImport}
        onCloseMonth={() => openMonthClose()}
        onSwitchProfile={() => setProfilesOpen(true)}
        month={month}
      />
      <ProfileSwitcher open={profilesOpen} onClose={() => setProfilesOpen(false)} />
    </div>
  );
}
