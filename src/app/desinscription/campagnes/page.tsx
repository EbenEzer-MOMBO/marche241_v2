import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DesinscriptionCampagnes } from './DesinscriptionCampagnes';

export const metadata: Metadata = {
  title: 'Désinscription',
  description: 'Ne plus recevoir les e-mails d’une boutique Marché 241.',
  robots: { index: false, follow: false }
};

export default function PageDesinscriptionCampagnes() {
  return (
    <main className="min-h-screen bg-[#f6f5f2] px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#508e27]">Marché 241</p>
        <div className="mt-6 rounded-2xl bg-white px-5 py-10 text-center shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:px-8">
          <Suspense fallback={<p className="text-sm text-[#5f6369]">Vérification du lien…</p>}>
            <DesinscriptionCampagnes />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
