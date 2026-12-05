import React, { useState, useEffect } from 'react';
import {
  Database,
  Archive,
  ShieldCheck,
  RotateCcw,
  RefreshCw,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2
} from 'lucide-react';
import {
  backupsApi,
  type BackupItem,
  type BackupPolicy,
  type RestorePreview,
  type RestoreResult
} from '../../api/backups';

export const BackupsWorkspaceTab: React.FC = () => {
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [policy, setPolicy] = useState<BackupPolicy>({ max_backups: 10, auto_rotation_enabled: false });
  const [loading, setLoading] = useState<boolean>(true);
  const [creating, setCreating] = useState<boolean>(false);
  const [backupNote, setBackupNote] = useState<string>('');
  const [includeAttachments, setIncludeAttachments] = useState<boolean>(true);

  // Restore Modal State
  const [selectedBackup, setSelectedBackup] = useState<BackupItem | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewData, setPreviewData] = useState<RestorePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmCheckbox, setConfirmCheckbox] = useState<boolean>(false);
  const [restoring, setRestoring] = useState<boolean>(false);
  const [restoreSuccess, setRestoreSuccess] = useState<RestoreResult | null>(null);

  // Policy Editing State
  const [isEditingPolicy, setIsEditingPolicy] = useState<boolean>(false);
  const [policyMax, setPolicyMax] = useState<number>(10);
  const [policyRotation, setPolicyRotation] = useState<boolean>(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [list, pol] = await Promise.all([
        backupsApi.listBackups(),
        backupsApi.getPolicy()
      ]);
      setBackups(list);
      setPolicy(pol);
      setPolicyMax(pol.max_backups);
      setPolicyRotation(pol.auto_rotation_enabled);
    } catch (err) {
      console.error('Failed to load backup data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await backupsApi.createBackup(backupNote.trim(), includeAttachments);
      setBackupNote('');
      await loadData();
    } catch (err: any) {
      alert(`Помилка створення резервної копії: ${err?.message || err}`);
    } finally {
      setCreating(false);
    }
  };

  const handleOpenRestoreModal = async (item: BackupItem) => {
    setSelectedBackup(item);
    setPreviewLoading(true);
    setPreviewData(null);
    setPreviewError(null);
    setConfirmCheckbox(false);
    setRestoreSuccess(null);

    try {
      const prev = await backupsApi.previewRestore(item.filename);
      setPreviewData(prev);
    } catch (err: any) {
      setPreviewError(err?.message || 'Помилка аналізу резервної копії');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!selectedBackup || !confirmCheckbox) return;
    setRestoring(true);
    try {
      const res = await backupsApi.executeRestore(selectedBackup.filename, true);
      setRestoreSuccess(res);
      await loadData();
    } catch (err: any) {
      alert(`Помилка відновлення: ${err?.message || err}`);
    } finally {
      setRestoring(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await backupsApi.updatePolicy({
        max_backups: policyMax,
        auto_rotation_enabled: policyRotation
      });
      setPolicy(updated);
      setIsEditingPolicy(false);
      await loadData();
    } catch (err: any) {
      alert(`Помилка оновлення політики: ${err?.message || err}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Create Backup Form */}
      <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-lg border bg-blue-500/10 border-blue-500/20 text-blue-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[#ededed]">
                  Резервне копіювання та аварійне відновлення (Disaster Recovery)
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  WAL-ONLINE SAFE
                </span>
              </div>
              <p className="text-xs text-[#8a8d93] mt-0.5">
                Гаряче створення цілісних копій SQLite через штатний Backup API, включення вкладень, перевірка контрольних сум та безпечне відновлення.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="toggle-policy-btn"
              onClick={() => setIsEditingPolicy(!isEditingPolicy)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1e2024] hover:bg-[#282b30] text-[#ededed] border border-[#2d3036] transition flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5 text-zinc-400" />
              <span>Політика ротації</span>
            </button>
          </div>
        </div>

        {/* Create Backup Input Box */}
        <form onSubmit={handleCreateBackup} className="pt-2 border-t border-[#202226] flex flex-col sm:flex-row items-center gap-3">
          <input
            type="text"
            data-testid="backup-note-input"
            value={backupNote}
            onChange={(e) => setBackupNote(e.target.value)}
            placeholder="Примітка до бекапу (наприклад, Перед оновленням стратегії ICT)..."
            className="flex-1 bg-[#111213] border border-[#26282c] rounded-lg px-3 py-2 text-xs text-[#ededed] placeholder-[#6b6e76] focus:outline-none focus:border-blue-500"
          />

          <label className="flex items-center gap-1.5 text-xs text-[#8a8d93] cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeAttachments}
              onChange={(e) => setIncludeAttachments(e.target.checked)}
              className="rounded bg-[#111213] border-[#26282c] text-blue-600 focus:ring-0"
            />
            <span>Включити вкладення (медіа)</span>
          </label>

          <button
            type="submit"
            data-testid="create-backup-btn"
            disabled={creating}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 shadow-sm transition flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
            <span>{creating ? 'Створення бекапу...' : 'Створити бекап зараз'}</span>
          </button>
        </form>

        {/* Policy Editor Form if toggled */}
        {isEditingPolicy && (
          <form onSubmit={handleSavePolicy} className="mt-3 p-3.5 bg-[#111213] border border-[#2d3036] rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#ededed]">Налаштування ротації резервних копій</span>
              <span className="text-[11px] text-[#8a8d93]">Старі копії не видаляються, доки ви явно не ввімкнете авторотацію.</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[#8a8d93] mb-1">Максимальна кількість збережених копій:</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={policyMax}
                  onChange={(e) => setPolicyMax(Number(e.target.value))}
                  className="w-full bg-[#161719] border border-[#26282c] rounded-lg px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  id="auto-rotation-toggle"
                  checked={policyRotation}
                  onChange={(e) => setPolicyRotation(e.target.checked)}
                  className="rounded bg-[#161719] border-[#26282c] text-blue-600 focus:ring-0"
                />
                <label htmlFor="auto-rotation-toggle" className="text-xs text-[#ededed] cursor-pointer">
                  Автоматично видаляти найстаріші копії при перевищенні ліміту
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#202226]">
              <button
                type="button"
                onClick={() => setIsEditingPolicy(false)}
                className="px-3 py-1 rounded text-xs text-[#8a8d93] hover:text-[#ededed]"
              >
                Скасувати
              </button>
              <button
                type="submit"
                className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white border border-zinc-700"
              >
                Зберегти політику
              </button>
            </div>
          </form>
        )}

        {/* Security & OS Storage Notice */}
        <div className="pt-2 border-t border-[#202226] flex flex-wrap items-center justify-between gap-3 text-xs text-[#8a8d93]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>
              API-ключі залишаються у <strong className="text-[#ededed]">Windows Vault</strong> і виключені з бекап-архівів. Усі архіви захищено контрольними сумами SHA-256.
            </span>
          </div>
          <div className="font-mono text-[11px]">
            Усього копій: <strong className="text-[#ededed]">{backups.length}</strong> | Ліміт ротації: <strong className="text-[#ededed]">{policy.max_backups}</strong> ({policy.auto_rotation_enabled ? 'Авто' : 'Вручну'})
          </div>
        </div>
      </div>

      {/* Backups List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#8a8d93]">
            Доступні резервні копії ({backups.length})
          </h4>
          <button
            onClick={loadData}
            className="text-xs text-[#8a8d93] hover:text-[#ededed] flex items-center gap-1 transition"
          >
            <RefreshCw className="w-3 h-3" />
            Оновити
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#8a8d93] bg-[#141517] rounded-xl border border-[#26282c]">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-400" />
            Завантаження списку копій...
          </div>
        ) : backups.length === 0 ? (
          <div className="p-8 text-center bg-[#141517] rounded-xl border border-dashed border-[#2d3036] space-y-2">
            <Archive className="w-8 h-8 text-[#555861] mx-auto" />
            <p className="text-xs font-medium text-[#ededed]">Резервних копій ще немає</p>
            <p className="text-xs text-[#8a8d93] max-w-md mx-auto">
              Створіть свій перший бекап для захисту торгових даних та прикріплених скриншотів.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {backups.map((b) => (
              <div
                key={b.filename}
                data-testid={`backup-row-${b.filename}`}
                className="bg-[#141517] border border-[#26282c] hover:border-[#35383e] rounded-xl p-4 transition-all shadow-sm"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm font-mono text-[#ededed]">{b.filename}</span>
                      
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                        b.is_valid
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                      }`}>
                        {b.is_valid ? 'ЦІЛІСНИЙ' : 'ПОШКОДЖЕНИЙ'}
                      </span>

                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#1e2024] text-[#8a8d93] border border-[#2d3036]">
                        {b.type === 'comprehensive_zip' ? 'ZIP BUNDLE' : 'SQLITE DB'}
                      </span>

                      {b.alembic_revision && (
                        <span className="text-[11px] font-mono text-blue-400 bg-blue-500/5 px-2 py-0.5 rounded border border-blue-500/15">
                          Rev: {b.alembic_revision}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#8a8d93]">
                      <span>Розмір: <strong className="text-zinc-300 font-mono">{(b.size_bytes / 1024).toFixed(1)} KB</strong></span>
                      <span>Створено: <span className="font-mono">{b.created_at.slice(0, 19).replace('T', ' ')}</span></span>
                      {b.attachments_count > 0 && (
                        <span>Вкладень: <strong className="text-zinc-300">{b.attachments_count}</strong></span>
                      )}
                      {b.database_stats && (
                        <span>
                          Ідей: <strong className="text-zinc-300">{b.database_stats.trading_ideas ?? 0}</strong> | Виконань: <strong className="text-zinc-300">{b.database_stats.executions ?? 0}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`restore-btn-${b.filename}`}
                      onClick={() => handleOpenRestoreModal(b)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1e2024] hover:bg-[#282b30] text-[#ededed] border border-[#2d3036] hover:border-blue-500/40 transition flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                      <span>Відновити...</span>
                    </button>
                  </div>
                </div>

                {b.error && (
                  <div className="mt-2.5 p-2 rounded bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>{b.error}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Restore Modal */}
      {selectedBackup && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#161719] border border-[#2d3036] rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-5 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-[#26282c]">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[#ededed]">
                  Аварійне відновлення з копії
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBackup(null)}
                className="text-[#8a8d93] hover:text-[#ededed] text-xs font-semibold px-2 py-1 rounded hover:bg-[#202226]"
              >
                ✕
              </button>
            </div>

            {previewLoading ? (
              <div className="p-8 text-center text-xs text-[#8a8d93]">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-400" />
                Перевірка цілісності архіву та контрольних сум SHA-256...
              </div>
            ) : previewError ? (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 space-y-2">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                  <span>Помилка валідації бекапу:</span>
                </div>
                <p className="leading-relaxed font-mono">{previewError}</p>
                <p className="text-[11px] text-zinc-400 mt-2">
                  Відновлення з цього файлу заблоковано для збереження цілісності робочих даних.
                </p>
              </div>
            ) : restoreSuccess ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 space-y-3">
                <div className="font-semibold flex items-center gap-2 text-sm text-emerald-400">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Відновлення виконано успішно!</span>
                </div>
                <div className="space-y-1 font-mono text-[11px] text-zinc-300">
                  <p>Цільова база: {restoreSuccess.target_database}</p>
                  <p>Створено страхувальний бекап: {restoreSuccess.safety_backup_created}</p>
                  <p>Відновлено ревізію: {restoreSuccess.restored_alembic_revision}</p>
                  <p>Ідей: {restoreSuccess.restored_stats?.trading_ideas} | Виконань: {restoreSuccess.restored_stats?.executions}</p>
                  <p>Відновлено вкладень: {restoreSuccess.restored_attachments_count}</p>
                </div>
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-300 rounded-lg text-xs">
                  <strong>Рекомендовано:</strong> Перезапустіть локальний сервер застосунку для повного оновлення кешу та з'єднань SQLite.
                </div>
                <div className="pt-2 text-right">
                  <button
                    onClick={() => setSelectedBackup(null)}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    Закрити
                  </button>
                </div>
              </div>
            ) : previewData ? (
              <div className="space-y-4">
                {/* Stats diff comparison card */}
                <div className="bg-[#111213] border border-[#26282c] rounded-xl p-4 text-xs space-y-3">
                  <div className="flex items-center justify-between text-[#8a8d93] pb-2 border-b border-[#202226]">
                    <span>Файл: <strong className="text-zinc-300 font-mono">{previewData.backup_filename}</strong></span>
                    <span className="font-mono">{previewData.created_at.slice(0, 19).replace('T', ' ')}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-[#161719] border border-[#202226] space-y-1">
                      <span className="text-[11px] text-[#8a8d93] uppercase font-bold">У поточній БД:</span>
                      <div className="font-mono text-[11px] space-y-0.5 text-zinc-300">
                        <div>Alembic: <strong>{previewData.current_revision || 'N/A'}</strong></div>
                        <div>Ідей: <strong>{previewData.current_stats?.trading_ideas ?? 0}</strong></div>
                        <div>Виконань: <strong>{previewData.current_stats?.executions ?? 0}</strong></div>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-[#161719] border border-blue-500/20 space-y-1">
                      <span className="text-[11px] text-blue-400 uppercase font-bold">Буде відновлено:</span>
                      <div className="font-mono text-[11px] space-y-0.5 text-zinc-300">
                        <div>Alembic: <strong>{previewData.backup_revision || 'N/A'}</strong></div>
                        <div>Ідей: <strong>{previewData.backup_stats?.trading_ideas ?? 0}</strong></div>
                        <div>Виконань: <strong>{previewData.backup_stats?.executions ?? 0}</strong></div>
                      </div>
                    </div>
                  </div>

                  {!previewData.schema_compatible && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                      <span>
                        Увага: Ревізії Alembic відрізняються (Копія: <code>{previewData.backup_revision}</code>, Поточна: <code>{previewData.current_revision}</code>). Після відновлення може знадобитися звірка схеми.
                      </span>
                    </div>
                  )}
                </div>

                {/* Safety Guarantee Notice */}
                <div className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/20 text-xs text-[#a0a3a9] space-y-1.5">
                  <div className="flex items-center gap-2 text-blue-400 font-semibold">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Гарантія безпеки (Safety Backup)</span>
                  </div>
                  <p className="leading-relaxed">
                    Перед перезаписом цільової бази даних система автоматично збереже повний страхувальний зліпок поточної БД у папку <code>backups/safety_pre_restore_*.db</code>. У разі будь-якого збою відбудеться миттєвий автоматичний відкат.
                  </p>
                </div>

                {/* Explicit confirmation checkbox */}
                <div className="flex items-start gap-2.5 pt-2">
                  <input
                    type="checkbox"
                    id="confirm-restore-checkbox"
                    data-testid="confirm-restore-checkbox"
                    checked={confirmCheckbox}
                    onChange={(e) => setConfirmCheckbox(e.target.checked)}
                    className="mt-0.5 rounded bg-[#111213] border-[#26282c] text-blue-600 focus:ring-0"
                  />
                  <label htmlFor="confirm-restore-checkbox" className="text-xs text-[#ededed] cursor-pointer leading-relaxed">
                    Я розумію наслідки та підтверджую заміну поточної бази даних і файлів вкладень вмістом обраної резервної копії.
                  </label>
                </div>

                {/* Modal Footer Buttons */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#26282c]">
                  <button
                    type="button"
                    onClick={() => setSelectedBackup(null)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1e2024] transition"
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    data-testid="execute-restore-btn"
                    disabled={!confirmCheckbox || restoring}
                    onClick={handleExecuteRestore}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white border border-rose-500 shadow-sm transition flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {restoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    <span>{restoring ? 'Відновлення...' : 'Підтвердити відновлення'}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
