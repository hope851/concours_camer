"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, MapPin, Search, SlidersHorizontal, X } from "lucide-react";

type Establishment = {
  id: string;
  nomEes: string;
  eesType: string;
  domaine: string;
  villeName: string;
  programmeCount: number;
  admissionCount: number;
};

export default function TutelleEstablishments({
  establishments,
}: {
  establishments: Establishment[];
}) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");

  const types = useMemo(
    () => Array.from(new Set(establishments.map((item) => item.eesType).filter(Boolean))).sort(),
    [establishments],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return establishments.filter((item) => {
      const matchesSearch =
        !term ||
        item.nomEes.toLowerCase().includes(term) ||
        item.domaine.toLowerCase().includes(term) ||
        item.villeName.toLowerCase().includes(term);
      return matchesSearch && (!type || item.eesType === type);
    });
  }, [establishments, search, type]);

  const clearFilters = () => {
    setSearch("");
    setType("");
  };

  return (
    <section className="glass-card rounded-[40px] p-6 sm:p-10 border-white/5 shadow-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5 mb-8">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-indigo-400 mb-2">
            Répertoire institutionnel
          </p>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight flex items-center gap-4">
            <div className="w-1.5 h-8 bg-blue-500 rounded-full" />
            Établissements rattachés
          </h2>
        </div>
        <div className="px-4 py-2 bg-blue-500/10 rounded-full border border-blue-500/20 text-blue-400 text-xs font-black whitespace-nowrap">
          {filtered.length} / {establishments.length}
        </div>
      </div>

      {establishments.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-3 mb-8">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nom, ville ou domaine..."
              className="w-full h-12 pl-11 pr-11 rounded-2xl bg-white/[0.04] border border-white/10 text-white placeholder:text-slate-600 outline-none focus:border-indigo-500/50 transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-white"
                aria-label="Effacer la recherche"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="relative">
            <SlidersHorizontal className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
            <select
              value={type}
              onChange={(event) => setType(event.target.value)}
              className="w-full h-12 pl-11 pr-4 rounded-2xl bg-white/[0.04] border border-white/10 text-white outline-none focus:border-indigo-500/50 transition [&>option]:bg-slate-900"
            >
              <option value="">Tous les types</option>
              {types.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((item) => (
            <Link
              key={item.id}
              href={`/explore/${item.id}`}
              className="group p-6 bg-white/[0.03] rounded-[28px] border border-white/5 hover:border-indigo-500/30 hover:bg-white/[0.05] transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="w-12 h-12 shrink-0 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-indigo-400" />
                </div>
                <ArrowRight className="w-5 h-5 text-indigo-400 shrink-0 mt-2 group-hover:translate-x-1 transition-transform" />
              </div>

              <h3 className="text-lg font-black text-white group-hover:text-indigo-300 transition-colors mt-5 mb-3">
                {item.nomEes}
              </h3>

              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider line-clamp-2">
                {item.domaine} • {item.eesType}
              </p>
              <p className="flex items-center gap-2 text-xs text-slate-400 mt-3">
                <MapPin className="w-3.5 h-3.5 text-pink-400" />
                {item.villeName || "Ville non renseignée"}
              </p>

              <div className="grid grid-cols-2 gap-3 mt-5 pt-5 border-t border-white/5">
                <div>
                  <p className="text-[9px] font-black text-slate-600 uppercase tracking-widest">Filières</p>
                  <p className="text-lg font-black text-white">{item.programmeCount}</p>
                </div>
                <div>
                  <p className="text-[9px] font-black text-slate-600 uppercase tracking-widest">Concours</p>
                  <p className="text-lg font-black text-white">{item.admissionCount}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="text-center py-14 border border-dashed border-white/10 rounded-[28px]">
          <p className="text-slate-400 font-bold mb-5">
            Aucun établissement ne correspond à ces critères.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="px-5 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black uppercase tracking-widest transition"
          >
            Réinitialiser
          </button>
        </div>
      )}
    </section>
  );
}
