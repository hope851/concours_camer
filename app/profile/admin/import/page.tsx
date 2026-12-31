'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Database,
  GraduationCap,
  Landmark,
  LoaderCircle,
  Newspaper,
  RefreshCw,
  Search,
  ShieldCheck,
  SkipForward,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { approveScrapedRecord, getImportRelations, loadScrapedRecords } from '@/app/action/import-scraped';
import type { ImportKind, ImportRecord, ImportRelations } from '@/app/action/import-scraped';
import { GetCurrentUser } from '@/app/action/user';

const tabs: {
  id: ImportKind;
  label: string;
  short: string;
  description: string;
  icon: typeof Database;
  hint: string;
}[] = [
  {
    id: 'tutelles',
    label: 'Tutelles',
    short: '1 · Tutelles',
    description: 'Ministères et organismes',
    icon: Landmark,
    hint: 'À valider en premier',
  },
  {
    id: 'ees',
    label: 'Établissements',
    short: '2 · EES',
    description: 'Écoles et universités',
    icon: GraduationCap,
    hint: 'Après les tutelles',
  },
  {
    id: 'admissions',
    label: 'Admissions',
    short: '3 · Concours',
    description: 'Sessions d’admission',
    icon: BookOpenCheck,
    hint: 'Après les EES',
  },
  {
    id: 'actualites',
    label: 'Actualités',
    short: '4 · News',
    description: 'Publications scrapées',
    icon: Newspaper,
    hint: 'Indépendant',
  },
];

type FieldDef = {
  key: string;
  label: string;
  multiline?: boolean;
  required?: boolean;
  type?: 'text' | 'date' | 'checkbox' | 'relation';
  relation?: keyof ImportRelations;
};

const fields: Record<ImportKind, FieldDef[]> = {
  tutelles: [
    { key: 'nomTutelle', label: 'Nom de la tutelle', required: true },
    { key: 'nomTutelleTech', label: 'Sigle / acronyme' },
    { key: 'nomPays', label: 'Pays', type: 'relation', relation: 'pays' },
    { key: 'siteTutelle', label: 'Site internet' },
    { key: 'logoTutelle', label: 'Logo (URL)' },
    { key: 'tutelleBio', label: 'Présentation', multiline: true },
  ],
  ees: [
    { key: 'nomEes', label: 'Nom de l’établissement', required: true },
    { key: 'domaine', label: 'Domaine', required: true },
    { key: 'eesType', label: 'Type (Public / Privé…)', required: true },
    { key: 'nomTutelle', label: 'Tutelle de rattachement', required: true, type: 'relation', relation: 'tutelles' },
    { key: 'nomVille', label: 'Ville', required: true, type: 'relation', relation: 'villes' },
    { key: 'siteEes', label: 'Site internet' },
    { key: 'logoEes', label: 'Logo (URL)' },
    { key: 'eesBio', label: 'Présentation', multiline: true },
  ],
  admissions: [
    { key: 'nomConcours', label: 'Nom du concours', required: true },
    { key: 'nomEes', label: 'Établissement', required: true, type: 'relation', relation: 'ees' },
    { key: 'dateOuverture', label: 'Ouverture des inscriptions', required: true, type: 'date' },
    { key: 'limiteDepot', label: 'Date limite de dépôt', required: true, type: 'date' },
    { key: 'dateExamEcrit', label: 'Examen écrit', type: 'date' },
    { key: 'dateExamOral', label: 'Examen oral', type: 'date' },
    { key: 'diplomeRequis', label: 'Diplôme requis' },
    { key: 'adressExam', label: 'Lieu de l’examen' },
    { key: 'etat', label: 'Session active', type: 'checkbox' },
    { key: 'concoursBio', label: 'Informations complémentaires', multiline: true },
  ],
  actualites: [
    { key: 'title', label: 'Titre', required: true },
    { key: 'category', label: 'Catégorie', required: true },
    { key: 'excerpt', label: 'Résumé' },
    { key: 'content', label: 'Contenu', required: true, multiline: true },
    { key: 'image', label: 'Image (URL)' },
    { key: 'sourceName', label: 'Source' },
    { key: 'sourceUrl', label: 'Lien de la source' },
    { key: 'isUrgent', label: 'Marquer comme urgent', type: 'checkbox' },
  ],
};

const aliases: Record<string, string[]> = {
  nomEes: ['name', 'nom', 'nom_ees', 'etablissement', 'établissement', 'school', 'ees'],
  domaine: ['domain', 'secteur'],
  eesType: ['type', 'ees_type', 'categorie', 'catégorie'],
  nomTutelle: ['tutelle', 'ministere', 'ministère', 'name', 'nom'],
  nomVille: ['ville', 'city'],
  nomPays: ['pays', 'paysSource', 'country'],
  nomTutelleTech: ['acronyme', 'sigle'],
  eesBio: ['description', 'bio', 'ees_bio'],
  tutelleBio: ['description', 'bio'],
  siteEes: ['siteWeb', 'site_ees', 'website'],
  siteTutelle: ['siteWeb', 'website'],
  logoEes: ['logo', 'image'],
  logoTutelle: ['logo', 'image'],
  nomConcours: ['name', 'titre', 'concours', 'title'],
  dateOuverture: ['dateDebut', 'date_ouverture', 'startDate'],
  limiteDepot: ['dateLimite', 'dateLimiteDepot', 'deadline', 'endDate'],
  dateExamEcrit: ['dateEcrit', 'examenEcrit'],
  dateExamOral: ['dateOral', 'examenOral'],
  diplomeRequis: ['diplome', 'niveauRequis'],
  adressExam: ['adresseExamen', 'lieuExamen'],
  concoursBio: ['description', 'bio'],
  etat: ['actif', 'active', 'ouvert'],
  title: ['titre', 'nom', 'headline'],
  category: ['categorie', 'type'],
  excerpt: ['resume', 'description'],
  content: ['contenu', 'body', 'description', 'resume'],
  image: ['imageUrl', 'photo'],
  sourceName: ['source', 'media'],
  sourceUrl: ['url', 'lien', 'link'],
  isUrgent: ['urgent'],
};

function pickValue(source: Record<string, unknown>, key: string) {
  const keys = new Map(Object.keys(source).map((name) => [name.toLowerCase(), name]));
  const sourceKey = [key, ...(aliases[key] || [])]
    .map((name) => keys.get(name.toLowerCase()))
    .find((name) => {
      if (!name) return false;
      const value = source[name];
      return value !== null && value !== undefined && (typeof value !== 'string' || value.trim() !== '');
    });
  return sourceKey ? source[sourceKey] : '';
}

function normalizeDocument(kind: ImportKind, source: Record<string, unknown>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const field of fields[kind]) {
    const value = pickValue(source, field.key);
    if (field.type === 'checkbox') {
      const raw = value == null ? '' : String(value).toLowerCase();
      normalized[field.key] = ['true', '1', 'oui', 'on', 'yes'].includes(raw) ? 'true' : 'false';
      continue;
    }
    const stringValue = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (field.type === 'date') {
      const match = stringValue.match(/\d{4}-\d{2}-\d{2}/);
      normalized[field.key] = match?.[0] || (stringValue ? stringValue.slice(0, 10) : '');
    } else {
      normalized[field.key] = stringValue;
    }
  }
  return normalized;
}

function recordTitle(kind: ImportKind, draft: Record<string, string>, fallback: string) {
  if (kind === 'ees') return draft.nomEes || fallback;
  if (kind === 'tutelles') return draft.nomTutelle || fallback;
  if (kind === 'admissions') return draft.nomConcours || fallback;
  return draft.title || fallback;
}

function sourceList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export default function ScrapedDataImportPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  const [kind, setKind] = useState<ImportKind>('ees');
  const [records, setRecords] = useState<ImportRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [statusMap, setStatusMap] = useState<Record<string, 'approved' | 'skipped'>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [relations, setRelations] = useState<ImportRelations | null>(null);

  const tab = tabs.find((item) => item.id === kind)!;
  const selected = records.find((record) => record.id === selectedId) || null;
  const draft = selected ? drafts[selected.id] || {} : {};
  const missingFields = selected ? sourceList(selected.data.missingRequiredFields) : [];
  const sourceWarnings = selected ? sourceList(selected.data.warnings) : [];

  useEffect(() => {
    Promise.all([GetCurrentUser(), getImportRelations()]).then(([user, relationOptions]) => {
      if (!user || user.role !== 'ADMIN') {
        router.replace('/profile');
        return;
      }
      setRelations(relationOptions);
      setAuthReady(true);
    }).catch(() => {
      setRelations({ pays: [], tutelles: [], villes: [], ees: [] });
      setAuthReady(true);
    });
  }, [router]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const result = await loadScrapedRecords(kind);
      setRecords(result);
      setDrafts(Object.fromEntries(result.map((record) => {
        const normalized = normalizeDocument(kind, record.data);
        if (relations) {
          for (const field of fields[kind]) {
            if (field.type !== 'relation' || !field.relation) continue;
            const value = normalized[field.key];
            if (!value) continue;
            const match = relations[field.relation].find((option) =>
              option.id === value ||
              option.label.toLocaleLowerCase('fr') === value.toLocaleLowerCase('fr') ||
              (field.relation === 'villes' && option.label.split(' — ')[0].toLocaleLowerCase('fr') === value.toLocaleLowerCase('fr'))
            );
            if (match) normalized[field.key] = match.id;
          }
        }
        return [record.id, normalized];
      })));
      setStatusMap({});
      setSelectedId(result[0]?.id ?? null);
    } catch (error) {
      setRecords([]);
      setDrafts({});
      setSelectedId(null);
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Impossible de charger les données MongoDB.',
      });
    } finally {
      setLoading(false);
    }
  }, [kind, relations]);

  useEffect(() => {
    if (!authReady || !relations) return;
    void refresh();
  }, [authReady, refresh, relations]);

  const pendingRecords = useMemo(
    () => records.filter((record) => !statusMap[record.id]),
    [records, statusMap],
  );

  const visibleRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    return records.filter((record) => {
      if (!query) return true;
      const values = Object.values(drafts[record.id] || {}).join(' ').toLowerCase();
      return values.includes(query) || record.id.toLowerCase().includes(query);
    });
  }, [records, drafts, search]);

  const stats = useMemo(() => {
    const approved = Object.values(statusMap).filter((value) => value === 'approved').length;
    const skipped = Object.values(statusMap).filter((value) => value === 'skipped').length;
    return {
      total: records.length,
      approved,
      skipped,
      pending: records.length - approved - skipped,
    };
  }, [records, statusMap]);

  function switchKind(next: ImportKind) {
    if (next === kind) return;
    startTransition(() => {
      setKind(next);
      setSearch('');
      setMessage(null);
      setShowRaw(false);
    });
  }

  function updateDraft(key: string, value: string) {
    if (!selectedId) return;
    setDrafts((current) => ({
      ...current,
      [selectedId]: { ...current[selectedId], [key]: value },
    }));
  }

  function selectNextPending(afterId?: string) {
    const queue = pendingRecords.filter((record) => record.id !== afterId);
    setSelectedId(queue[0]?.id ?? null);
  }

  async function submitSelected() {
    if (!selectedId) return;
    setSaving(true);
    setMessage(null);
    const result = await approveScrapedRecord(kind, drafts[selectedId] || {});
    if (result.error) {
      setMessage({ type: 'error', text: result.error });
    } else {
      setStatusMap((current) => ({ ...current, [selectedId]: 'approved' }));
      setMessage({ type: 'success', text: 'Fiche validée et intégrée dans Concours-Camer.' });
      selectNextPending(selectedId);
    }
    setSaving(false);
  }

  function skipSelected() {
    if (!selectedId) return;
    setStatusMap((current) => ({ ...current, [selectedId]: 'skipped' }));
    setMessage({ type: 'success', text: 'Fiche ignorée pour cette session.' });
    selectNextPending(selectedId);
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <LoaderCircle className="animate-spin text-cyan-400" size={40} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 selection:bg-cyan-500/30">
      <Navbar />

      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -right-[12%] -top-[8%] h-[42%] w-[42%] rounded-full bg-cyan-600/10 blur-[120px]" />
        <div className="absolute -bottom-[12%] -left-[8%] h-[42%] w-[42%] rounded-full bg-slate-500/10 blur-[120px]" />
      </div>

      <main className="relative mx-auto max-w-7xl px-4 pb-16 pt-28 sm:px-6 lg:px-8">
        <Link
          href="/profile/admin"
          className="mb-8 inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"
        >
          <ArrowLeft size={16} />
          Retour à la console admin
        </Link>

        <div className="mb-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 text-cyan-300">
              <ShieldCheck size={18} />
              <span className="text-xs font-black uppercase tracking-[0.22em]">Validation des imports</span>
            </div>
            <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">Revue MongoDB</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">
              Actualisez les fiches scrapées, corrigez chaque champ sur le formulaire, puis autorisez
              explicitement l’écriture dans la base Concours-Camer.
            </p>
          </div>

          <button
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl border border-cyan-400/30 bg-cyan-400/10 px-5 py-3.5 text-sm font-bold text-cyan-100 transition hover:bg-cyan-400/20 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Actualiser depuis MongoDB
          </button>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = kind === item.id;
            return (
              <button
                key={item.id}
                onClick={() => switchKind(item.id)}
                className={`rounded-3xl border p-4 text-left transition ${
                  active
                    ? 'border-cyan-400/40 bg-cyan-400/10 shadow-lg shadow-cyan-950/20'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]'
                } ${isPending && active ? 'opacity-80' : ''}`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <Icon size={18} className={active ? 'text-cyan-300' : 'text-slate-400'} />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{item.hint}</span>
                </div>
                <div className="text-sm font-bold text-white">{item.short}</div>
                <div className="mt-1 text-xs text-slate-500">{item.description}</div>
              </button>
            );
          })}
        </div>

        <div className="mb-5 grid gap-3 sm:grid-cols-4">
          {[
            { label: 'Chargées', value: stats.total },
            { label: 'En attente', value: stats.pending },
            { label: 'Validées', value: stats.approved },
            { label: 'Ignorées', value: stats.skipped },
          ].map((item) => (
            <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">{item.label}</div>
              <div className="mt-1 text-2xl font-black text-white">{item.value}</div>
            </div>
          ))}
        </div>

        {message && (
          <div
            role="status"
            className={`mb-5 flex items-start gap-3 rounded-2xl border p-4 text-sm ${
              message.type === 'error'
                ? 'border-rose-400/20 bg-rose-400/[0.08] text-rose-200'
                : 'border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-200'
            }`}
          >
            {message.type === 'error' ? (
              <X size={17} className="mt-0.5 shrink-0" />
            ) : (
              <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
            )}
            {message.text}
          </div>
        )}

        <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.03] shadow-2xl shadow-black/20">
          <div className="flex flex-col gap-4 border-b border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-white/5 p-2.5 text-cyan-300">
                <Database size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-white">{tab.label}</div>
                <div className="text-xs text-slate-500">
                  {loading ? 'Lecture MongoDB…' : `${records.length} fiche${records.length > 1 ? 's' : ''} · choix explicite avant écriture`}
                </div>
              </div>
            </div>
            <label className="relative block w-full sm:max-w-xs">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filtrer les fiches…"
                className="w-full rounded-xl border border-white/10 bg-slate-950/60 py-2.5 pl-10 pr-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-400/40"
              />
            </label>
          </div>

          {loading && records.length === 0 ? (
            <div className="py-28 text-center">
              <LoaderCircle size={28} className="mx-auto animate-spin text-cyan-300" />
              <p className="mt-4 text-sm text-slate-400">Chargement des documents scrapés…</p>
            </div>
          ) : records.length === 0 ? (
            <div className="px-6 py-24 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5 text-slate-400">
                <Database size={24} />
              </div>
              <h2 className="mt-5 text-lg font-bold text-white">Aucune fiche à examiner</h2>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">
                {kind === 'admissions'
                  ? 'Aucune session n’a été trouvée dans sessions_admission ou dans les autres collections d’admission configurées. Vérifiez aussi que des champs nomConcours, dateOuverture et limiteDepot sont présents.'
                  : 'Vérifiez MONGODB_URI, MONGODB_DATABASE et les noms de collections dans .env.local, puis cliquez sur Actualiser.'}
              </p>
            </div>
          ) : (
            <div className="grid lg:grid-cols-[320px_minmax(0,1fr)]">
              <aside className="max-h-[70vh] overflow-y-auto border-b border-white/10 lg:border-b-0 lg:border-r">
                {visibleRecords.map((record, index) => {
                  const itemDraft = drafts[record.id] || {};
                  const status = statusMap[record.id];
                  const active = selectedId === record.id;
                  const title = recordTitle(kind, itemDraft, `Fiche ${index + 1}`);
                  return (
                    <button
                      key={record.id}
                      onClick={() => {
                        setSelectedId(record.id);
                        setShowRaw(false);
                        setMessage(null);
                      }}
                      className={`flex w-full items-start gap-3 border-b border-white/5 px-4 py-3.5 text-left transition ${
                        active ? 'bg-cyan-400/10' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-[11px] font-bold text-slate-400">
                        {String(index + 1).padStart(2, '0')}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-white">{title}</div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                          {status === 'approved' && (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <CheckCircle2 size={12} /> Validée
                            </span>
                          )}
                          {status === 'skipped' && (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <SkipForward size={12} /> Ignorée
                            </span>
                          )}
                          {!status && <span>En attente</span>}
                        </div>
                      </div>
                      <ChevronRight size={14} className={`mt-1 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-600'}`} />
                    </button>
                  );
                })}
                {visibleRecords.length === 0 && (
                  <div className="px-4 py-10 text-center text-sm text-slate-500">
                    Aucun résultat pour « {search} ».
                  </div>
                )}
              </aside>

              <section className="min-h-[70vh] p-5 sm:p-7">
                {!selected ? (
                  <div className="flex h-full min-h-[420px] flex-col items-center justify-center text-center">
                    <CheckCircle2 className="text-emerald-300" size={36} />
                    <h2 className="mt-4 text-xl font-bold text-white">File terminée</h2>
                    <p className="mt-2 max-w-md text-sm text-slate-500">
                      Toutes les fiches visibles ont été traitées. Changez de catégorie ou actualisez MongoDB.
                    </p>
                  </div>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submitSelected();
                    }}
                    className="space-y-6"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
                          Autorisation en cours
                        </div>
                        <h2 className="mt-1 text-2xl font-black text-white">
                          {recordTitle(kind, draft, 'Fiche sélectionnée')}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">Source MongoDB · ID {selected.id}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowRaw((value) => !value)}
                        className="inline-flex items-center gap-2 self-start rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
                      >
                        <Code2 size={14} />
                        {showRaw ? 'Masquer la source' : 'Voir la source brute'}
                      </button>
                    </div>

                    {showRaw && (
                      <pre className="max-h-56 overflow-auto rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-[11px] leading-5 text-slate-400">
                        {JSON.stringify(selected.data, null, 2)}
                      </pre>
                    )}

                    {(missingFields.length > 0 || sourceWarnings.length > 0) && (
                      <div className="space-y-2 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4">
                        <div className="text-xs font-bold uppercase tracking-[0.14em] text-amber-200">
                          Points signalés par le scraping
                        </div>
                        {missingFields.length > 0 && (
                          <p className="text-xs leading-5 text-amber-100/80">
                            Champs source incomplets : {missingFields.join(', ')}. Complétez les champs du formulaire avant validation.
                          </p>
                        )}
                        {sourceWarnings.map((warning, index) => (
                          <p key={index} className="text-xs leading-5 text-amber-100/80">• {warning}</p>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      {fields[kind].map((field) => {
                        if (field.type === 'relation') {
                          const options = field.relation ? relations?.[field.relation] || [] : [];
                          const value = draft[field.key] || '';
                          const hasValue = options.some((option) => option.id === value || option.label === value);
                          return (
                            <label key={field.key} className={field.multiline ? 'md:col-span-2' : ''}>
                              <span className="mb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
                                {field.label}
                                {field.required && <span className="text-cyan-300">*</span>}
                              </span>
                              <select
                                required={field.required}
                                disabled={!!statusMap[selected.id]}
                                value={value}
                                onChange={(event) => updateDraft(field.key, event.target.value)}
                                className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40 disabled:opacity-55"
                              >
                                <option value="">-- Sélectionner une relation --</option>
                                {value && !hasValue && (
                                  <option value={value}>{value} (valeur source non reconnue)</option>
                                )}
                                {options.map((option) => (
                                  <option key={option.id} value={option.id}>{option.label}</option>
                                ))}
                              </select>
                              <span className="mt-1.5 block text-[11px] leading-4 text-slate-600">
                                Choisissez une donnée existante pour créer la relation.
                              </span>
                            </label>
                          );
                        }

                        if (field.type === 'checkbox') {
                          return (
                            <label
                              key={field.key}
                              className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 md:col-span-2"
                            >
                              <input
                                type="checkbox"
                                checked={draft[field.key] === 'true'}
                                disabled={!!statusMap[selected.id]}
                                onChange={(event) => updateDraft(field.key, event.target.checked ? 'true' : 'false')}
                                className="h-4 w-4 rounded border-white/20 bg-slate-900 text-cyan-400 focus:ring-cyan-400/40"
                              />
                              <span className="text-sm font-semibold text-slate-200">{field.label}</span>
                            </label>
                          );
                        }

                        return (
                          <label key={field.key} className={field.multiline ? 'md:col-span-2' : ''}>
                            <span className="mb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
                              {field.label}
                              {field.required && <span className="text-cyan-300">*</span>}
                            </span>
                            {field.multiline ? (
                              <textarea
                                required={field.required}
                                disabled={!!statusMap[selected.id]}
                                rows={field.key === 'content' || field.key.includes('Bio') ? 5 : 3}
                                value={draft[field.key] || ''}
                                onChange={(event) => updateDraft(field.key, event.target.value)}
                                className="w-full resize-y rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm leading-6 text-slate-100 outline-none transition focus:border-cyan-400/40 disabled:opacity-55"
                                placeholder="Compléter ou corriger avant validation"
                              />
                            ) : (
                              <input
                                type={field.type === 'date' ? 'date' : 'text'}
                                required={field.required}
                                disabled={!!statusMap[selected.id]}
                                value={draft[field.key] || ''}
                                onChange={(event) => updateDraft(field.key, event.target.value)}
                                className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40 disabled:opacity-55"
                                placeholder="Compléter ou corriger avant validation"
                              />
                            )}
                          </label>
                        );
                      })}
                    </div>

                    {!statusMap[selected.id] ? (
                      <div className="flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
                        <p className="max-w-xl text-xs leading-5 text-slate-500">
                          Seuls les champs affichés ici seront écrits dans PostgreSQL. Corrigez-les avant
                          d’autoriser l’intégration.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={skipSelected}
                            disabled={saving}
                            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-white/10"
                          >
                            <SkipForward size={16} />
                            Ignorer
                          </button>
                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
                          >
                            {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
                            {saving ? 'Enregistrement…' : 'Valider et intégrer'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
                        Cette fiche a déjà été traitée dans la session en cours.
                      </div>
                    )}
                  </form>
                )}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
