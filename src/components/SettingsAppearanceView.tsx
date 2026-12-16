import React, {useEffect, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  HardDrive,
  Info,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {getStorageUsage, SILLAGE_ARTWORKS} from '../lib/db';
import {formatBytes} from '../lib/format';
import {
  applyAppUpdate,
  checkForAppUpdate,
  subscribePWAUpdate,
} from '../lib/pwaUpdate';
import type {OfflineTrack, ThemeMode} from '../types/music';
import {PWAInstallButton} from './PWAInstallButton';

interface SettingsAppearanceViewProps {
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  onClose: () => void;
  tracks: OfflineTrack[];
  isOnline: boolean;
  onClearAll: () => void;
}

export const SettingsAppearanceView: React.FC<SettingsAppearanceViewProps> = ({
  theme,
  onChangeTheme,
  onClose,
  tracks,
  isOnline,
  onClearAll,
}) => {
  const [estimate, setEstimate] = useState<{usage: number; quota: number}>({
    usage: 0,
    quota: 0,
  });
  const [confirmClear, setConfirmClear] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);

  useEffect(() => {
    void getStorageUsage().then(setEstimate);
  }, [tracks.length]);

  useEffect(() => subscribePWAUpdate(setUpdateAvailable), []);

  const handleCheckUpdate = async () => {
    if (!isOnline) {
      setUpdateMessage('Connexion Internet requise pour vérifier les mises à jour.');
      return;
    }
    setCheckingUpdate(true);
    setUpdateMessage(null);
    const result = await checkForAppUpdate();
    setCheckingUpdate(false);
    if (result === 'available') {
      setUpdateAvailable(true);
      setUpdateMessage('Nouvelle version prête à être installée.');
    } else if (result === 'up-to-date') {
      setUpdateMessage('DNL est déjà à jour.');
    } else {
      window.location.reload();
    }
  };

  const audioBytes = tracks.reduce((sum, t) => sum + t.sizeBytes, 0);

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-8">
      {/* Top Bar */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Retour"
          className="w-10 h-10 rounded-full bg-[#EFE8FA] dark:bg-[#1D182C] text-[#161224] dark:text-[#F8F7FC] flex items-center justify-center hover:opacity-85 transition-opacity cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <span className="text-sm font-medium text-[#675C80] dark:text-[#9E95B5]">
          Réglages
        </span>
      </div>

      {/* Heading */}
      <div>
        <p className="text-[11px] font-semibold tracking-wider uppercase text-[#6D38C5] dark:text-[#C4B5FD]">
          Personnalisation
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#161224] dark:text-[#F8F7FC]">
          Apparence
        </h1>
        <p className="mt-1 text-sm text-[#675C80] dark:text-[#9E95B5]">
          Choisis le thème de ton interface.
        </p>
      </div>

      {/* Thème de l'application */}
      <div className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
          Thème de l&apos;application
        </h2>

        <div className="grid grid-cols-2 gap-3.5">
          {/* Light Theme Card */}
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`text-left rounded-2xl p-3 border transition-all cursor-pointer ${
              theme === 'light'
                ? 'border-2 border-[#6D38C5] dark:border-[#C4B5FD] bg-white dark:bg-[#1D182C]'
                : 'border border-[#E3DAF4] dark:border-white/10 bg-[#F3EEFC]/60 dark:bg-[#151221]'
            }`}
          >
            {/* Miniature Light Preview */}
            <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-2.5 space-y-2 overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#161224]">DNL</span>
                <Sun className="w-3 h-3 text-[#6D38C5]" />
              </div>
              <div className="relative h-12 rounded-lg overflow-hidden bg-[#161224]">
                <img
                  src={SILLAGE_ARTWORKS.mixFrequences}
                  alt=""
                  className="w-full h-full object-cover opacity-90"
                />
              </div>
              <div className="space-y-1">
                <div className="h-1.5 w-14 rounded-full bg-[#161224]" />
                <div className="h-1 w-20 rounded-full bg-[#CFC6E3]" />
              </div>
              <div className="h-5 rounded-md bg-[#ECE4FA] flex items-center px-1.5 gap-1.5">
                <div className="w-3 h-3 rounded bg-[#6D38C5]" />
                <div className="h-1 w-10 rounded-full bg-[#6D38C5]/50" />
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between">
              <div>
                <p className="font-display text-sm font-bold text-[#161224] dark:text-[#F8F7FC]">
                  Clair
                </p>
                <p className="text-[11px] text-[#675C80] dark:text-[#9E95B5]">
                  Lumineux et épuré
                </p>
              </div>
              {theme === 'light' ? (
                <CheckCircle2 className="w-5 h-5 text-[#6D38C5] dark:text-[#C4B5FD] shrink-0" />
              ) : (
                <Circle className="w-5 h-5 text-[#B4A9CC] dark:text-[#574E6E] shrink-0" />
              )}
            </div>
          </button>

          {/* Dark Theme Card */}
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`text-left rounded-2xl p-3 border transition-all cursor-pointer ${
              theme === 'dark'
                ? 'border-2 border-[#6D38C5] dark:border-[#C4B5FD] bg-white dark:bg-[#1D182C]'
                : 'border border-[#E3DAF4] dark:border-white/10 bg-[#F3EEFC]/60 dark:bg-[#151221]'
            }`}
          >
            {/* Miniature Dark Preview */}
            <div className="rounded-xl bg-[#0B0913] border border-white/10 p-2.5 space-y-2 overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#F8F7FC]">DNL</span>
                <Moon className="w-3 h-3 text-[#C4B5FD]" />
              </div>
              <div className="relative h-12 rounded-lg overflow-hidden bg-[#1D182C]">
                <img
                  src={SILLAGE_ARTWORKS.mixFrequences}
                  alt=""
                  className="w-full h-full object-cover opacity-90"
                />
              </div>
              <div className="space-y-1">
                <div className="h-1.5 w-14 rounded-full bg-[#F8F7FC]" />
                <div className="h-1 w-20 rounded-full bg-[#433A5C]" />
              </div>
              <div className="h-5 rounded-md bg-[#1D182C] flex items-center px-1.5 gap-1.5">
                <div className="w-3 h-3 rounded bg-[#C4B5FD]" />
                <div className="h-1 w-10 rounded-full bg-white/30" />
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between">
              <div>
                <p className="font-display text-sm font-bold text-[#161224] dark:text-[#F8F7FC]">
                  Sombre
                </p>
                <p className="text-[11px] text-[#675C80] dark:text-[#9E95B5]">
                  Doux et contrasté
                </p>
              </div>
              {theme === 'dark' ? (
                <CheckCircle2 className="w-5 h-5 text-[#6D38C5] dark:text-[#C4B5FD] shrink-0" />
              ) : (
                <Circle className="w-5 h-5 text-[#B4A9CC] dark:text-[#574E6E] shrink-0" />
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Appliqué immédiatement notice */}
      <div className="rounded-2xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 p-4 flex items-center gap-3.5">
        <div className="w-9 h-9 rounded-full bg-[#6D38C5]/12 dark:bg-[#C4B5FD]/14 text-[#6D38C5] dark:text-[#C4B5FD] flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" />
        </div>
        <div>
          <p className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
            Appliqué immédiatement
          </p>
          <p className="text-xs text-[#675C80] dark:text-[#9E95B5]">
            Le thème s&apos;applique à tous les écrans.
          </p>
        </div>
      </div>

      {/* Offline Storage & PWA section */}
      <div className="rounded-2xl bg-[#F2ECFC] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/8 p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-[#6D38C5] dark:text-[#C4B5FD]" />
            <span className="text-sm font-semibold text-[#161224] dark:text-[#F8F7FC]">
              Stockage hors-ligne
            </span>
          </div>
          <span className="font-mono-nums text-xs text-[#675C80] dark:text-[#9E95B5]">
            {formatBytes(audioBytes)}
            {estimate.quota > 0 ? ` / ${formatBytes(estimate.quota)}` : ''}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs text-[#675C80] dark:text-[#9E95B5]">
          <span className="inline-flex items-center gap-1.5">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-[#6D38C5] dark:text-[#C4B5FD]" />
            )}
            <span>{isOnline ? 'Connexion active' : 'Mode hors-ligne actif'}</span>
          </span>
          <span className="font-mono-nums">{tracks.length} morceaux locaux</span>
        </div>

        <PWAInstallButton />

        <div className="pt-2 border-t border-[#E3DAF4] dark:border-white/8 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#161224] dark:text-[#F8F7FC]">
                Mises à jour de l&apos;application
              </p>
              <p className="text-[11px] text-[#675C80] dark:text-[#9E95B5]">
                Vos morceaux hors-ligne et playlists sont conservés lors des mises à jour.
              </p>
            </div>
            {updateAvailable ? (
              <button
                type="button"
                onClick={() => void applyAppUpdate()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Installer la mise à jour</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void handleCheckUpdate()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#1D182C] border border-[#E3DAF4] dark:border-white/12 text-xs font-medium text-[#161224] dark:text-[#F8F7FC] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#6D38C5] dark:text-[#C4B5FD] ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>{checkingUpdate ? 'Vérification...' : 'Vérifier les mises à jour'}</span>
              </button>
            )}
          </div>
          {updateMessage && (
            <p className="text-xs text-[#6D38C5] dark:text-[#C4B5FD] font-medium">
              {updateMessage}
            </p>
          )}
        </div>

        {tracks.length > 0 && (
          <div className="pt-2 border-t border-[#E3DAF4] dark:border-white/8 flex items-center justify-between">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Vider les morceaux hors-ligne</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 w-full justify-between">
                <span className="text-xs text-[#161224] dark:text-[#F8F7FC]">
                  Supprimer les {tracks.length} morceaux ?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-1.5 rounded-lg bg-black/5 dark:bg-white/10 text-xs cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Primary CTA Terminé */}
      <button
        type="button"
        onClick={onClose}
        className="w-full min-h-[50px] rounded-2xl bg-[#6D38C5] hover:bg-[#5B2BB0] dark:bg-[#C4B5FD] dark:hover:bg-[#D5C8FE] text-white dark:text-[#0E0B16] font-display font-semibold text-sm transition-colors cursor-pointer"
      >
        Terminé
      </button>
    </div>
  );
};
