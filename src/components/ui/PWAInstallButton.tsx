import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
} from '../world/DrawnWorldIcons';
import { usePWAInstall } from './usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install StoryMaker as a standalone app"
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
      >
        <Download size={13} />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Add StoryMaker to your Home Screen"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
        >
          <Download size={13} />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
            <div className={`w-full max-w-sm rounded-2xl p-5 space-y-3 ${EMBOSSED_PANEL_CLASS}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Install StoryMaker
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="p-1 rounded-lg text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="text-xs font-medium leading-relaxed text-[#41644D] dark:text-[#C5D8CB]">
                1. Tap the{' '}
                <span className="inline-flex items-center gap-1 font-black text-slate-900 dark:text-white">
                  <Share size={12} /> Share
                </span>{' '}
                button in Safari.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className={`w-full py-2 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
