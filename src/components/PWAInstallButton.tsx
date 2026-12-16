import React, {useEffect, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }
  }, []);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard permission denial
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`flex items-center justify-center gap-2 rounded-xl bg-[#6D38C5] hover:bg-[#5B2BB0] dark:bg-[#C4B5FD] dark:hover:bg-[#D5C8FE] text-white dark:text-[#0E0B16] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact
            ? 'min-h-[38px] px-3 py-1.5 text-xs'
            : 'w-full min-h-[44px] px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Télécharger' : "Télécharger l'app"}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#FAF8FF] dark:bg-[#171324] border border-[#E3DAF4] dark:border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#6D38C5]/12 dark:bg-[#C4B5FD]/15 text-[#6D38C5] dark:text-[#C4B5FD] flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-[#161224] dark:text-[#F8F7FC]">
                  Installer DNL sur votre appareil
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#675C80] dark:text-[#9E95B5] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-xl bg-[#EFE8FA] dark:bg-[#221C35] p-3.5 space-y-2.5">
                <p className="text-xs text-[#161224] dark:text-[#F8F7FC] leading-relaxed">
                  L&apos;installation directe est bloquée dans l&apos;aperçu intégré. Ouvrez DNL dans un onglet dédié pour lancer le téléchargement sur votre appareil :
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Ouvrir en plein écran</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="min-h-[38px] px-3 py-2 rounded-xl bg-white dark:bg-[#151221] border border-[#E3DAF4] dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copié</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copier le lien</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-[#675C80] dark:text-[#9E95B5] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums text-[#6D38C5] dark:text-[#C4B5FD] font-semibold">1.</span>
                  <span>
                    Ouvrez DNL dans <strong className="text-[#161224] dark:text-white">Safari</strong> puis appuyez sur{' '}
                    <strong className="text-[#161224] dark:text-white inline-flex items-center gap-1">
                      Partager <Share className="w-3.5 h-3.5" />
                    </strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums text-[#6D38C5] dark:text-[#C4B5FD] font-semibold">2.</span>
                  <span>
                    Touchez <strong className="text-[#161224] dark:text-white">Sur l&apos;écran d&apos;accueil</strong> pour installer l&apos;application hors-ligne.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-[#675C80] dark:text-[#9E95B5] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums text-[#6D38C5] dark:text-[#C4B5FD] font-semibold">1.</span>
                  <span>
                    Sur <strong className="text-[#161224] dark:text-white">Android (Chrome)</strong> : ouvrez le menu <strong className="text-[#161224] dark:text-white">⋮</strong> et touchez <strong className="text-[#161224] dark:text-white">Installer l&apos;application</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-nums text-[#6D38C5] dark:text-[#C4B5FD] font-semibold">2.</span>
                  <span>
                    Sur <strong className="text-[#161224] dark:text-white">PC / Mac (Chrome ou Edge)</strong> : cliquez sur l&apos;icône <strong className="text-[#161224] dark:text-white">Installer DNL</strong> à droite de la barre d&apos;adresse.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#6D38C5] dark:bg-[#C4B5FD] text-white dark:text-[#0E0B16] font-semibold text-sm cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
