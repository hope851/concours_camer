import prisma from "@/lib/prisma";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, MapPin, ArrowRight, ExternalLink, Sparkles, Landmark } from "lucide-react";
import Navbar from "@/components/Navbar";
import FollowTutelleButton from "@/components/FollowTutelleButton";
import { IsFollowingTutelle } from "@/app/action/user";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function TutelleDetail({ params }: Props) {
  const { id } = await params;

  const tutelle = await prisma.tutelleInstitutionelle.findUnique({
    where: { id },
    include: {
      pays: true,
      ees: {
        include: {
          ville: true,
          _count: { select: { programme: true, sessionAdmission: true } }
        }
      },
      news: {
        orderBy: { createdAt: "desc" },
        take: 5,
      },
      _count: { select: { ees: true } }
    },
  });

  if (!tutelle) return notFound();
  const isFollowing = await IsFollowingTutelle(id);

  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(date));

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-950 via-slate-900 to-slate-950 text-white selection:bg-indigo-500/30">
      <Navbar />

      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-[10%] -right-[10%] w-[50%] h-[50%] bg-indigo-600/10 rounded-full blur-[120px]" />
        <div className="absolute -bottom-[10%] -left-[10%] w-[50%] h-[50%] bg-amber-600/10 rounded-full blur-[120px]" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-6 py-32">
        <div className="mb-16 animate-scale-in">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] font-black uppercase tracking-[0.2em] mb-6">
            <Sparkles size={12} /> Tutelle institutionnelle
          </div>
          <h1 className="text-5xl md:text-7xl font-black tracking-tighter mb-6 leading-none">{tutelle.nomTutelle}</h1>
          {tutelle.nomTutelleTech && (
            <p className="text-lg font-black uppercase tracking-[0.25em] text-indigo-400 mb-8">{tutelle.nomTutelleTech}</p>
          )}

          <FollowTutelleButton tutelleId={tutelle.id} initialFollowing={isFollowing} />

          <div className="flex flex-wrap gap-4 mt-8">
            <div className="flex items-center gap-3 bg-white/5 px-5 py-3 rounded-2xl border border-white/10">
              <MapPin className="w-4 h-4 text-pink-400" />
              <span className="font-bold text-slate-300">{tutelle.pays.nomPays}</span>
            </div>
            <div className="flex items-center gap-3 bg-white/5 px-5 py-3 rounded-2xl border border-white/10">
              <Building2 className="w-4 h-4 text-indigo-400" />
              <span className="font-bold text-slate-300">{tutelle._count.ees} établissements rattachés</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <main className="lg:col-span-8 space-y-10">
            <section className="glass-card rounded-[40px] p-10 border-white/5 shadow-2xl">
              <h2 className="text-2xl font-black uppercase tracking-tight mb-8 flex items-center gap-4">
                <div className="w-1.5 h-8 bg-indigo-500 rounded-full" />
                Présentation
              </h2>
              <p className="text-slate-400 text-lg font-medium leading-relaxed">
                {tutelle.tutelleBio || `La tutelle ${tutelle.nomTutelle} encadre et accompagne les établissements d’enseignement supérieur placés sous son autorité.`}
              </p>
            </section>

            <section className="glass-card rounded-[40px] p-10 border-white/5 shadow-2xl">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-black uppercase tracking-tight flex items-center gap-4">
                  <div className="w-1.5 h-8 bg-blue-500 rounded-full" />
                  Établissements
                </h2>
                <div className="px-4 py-1.5 bg-blue-500/10 rounded-full border border-blue-500/20 text-blue-400 text-xs font-black">
                  {tutelle._count.ees}
                </div>
              </div>

              {tutelle.ees.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {tutelle.ees.map((e) => (
                    <Link
                      key={e.id}
                      href={`/explore/${e.id}`}
                      className="group p-6 bg-white/[0.03] rounded-[28px] border border-white/5 hover:border-indigo-500/30 transition-all"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="text-lg font-black text-white group-hover:text-indigo-300 transition-colors mb-2">{e.nomEes}</h3>
                          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{e.ville?.nomVille || "Ville non renseignée"} • {e.eesType}</p>
                        </div>
                        <ArrowRight className="w-5 h-5 text-indigo-400 shrink-0 group-hover:translate-x-1 transition-transform" />
                      </div>
                      <div className="flex gap-5 mt-5 pt-5 border-t border-white/5">
                        <span className="text-xs text-slate-400"><strong className="text-white">{e._count.programme}</strong> filières</span>
                        <span className="text-xs text-slate-400"><strong className="text-white">{e._count.sessionAdmission}</strong> concours</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-center py-10 text-slate-500 font-bold italic">Aucun établissement rattaché pour le moment.</p>
              )}
            </section>
          </main>

          <aside className="lg:col-span-4 space-y-8">
            <div className="glass-card rounded-[40px] p-10 border-white/5 shadow-2xl text-center">
              <div className="w-20 h-20 mx-auto bg-indigo-500/20 rounded-3xl flex items-center justify-center mb-7 border border-indigo-500/30">
                {tutelle.logoTutelle ? (
                  <img src={tutelle.logoTutelle} alt="" className="w-14 h-14 object-contain" />
                ) : (
                  <Landmark size={32} className="text-indigo-400" />
                )}
              </div>
              <h3 className="text-xl font-black uppercase tracking-tight mb-4">Portail officiel</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-8">Consultez les informations officielles directement auprès de cette tutelle.</p>
              {tutelle.siteTutelle ? (
                <a
                  href={tutelle.siteTutelle.startsWith("http") ? tutelle.siteTutelle : `https://${tutelle.siteTutelle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-5 bg-linear-to-r from-indigo-500 to-blue-600 text-white font-black uppercase tracking-[0.2em] text-[10px] rounded-[20px] shadow-xl transition-all flex items-center justify-center gap-3 hover:scale-[1.02]"
                >
                  Visiter le site <ExternalLink size={16} />
                </a>
              ) : (
                <div className="w-full py-5 bg-white/5 text-slate-600 font-black uppercase tracking-[0.2em] text-[10px] rounded-[20px] border border-white/5">
                  Portail non configuré
                </div>
              )}
            </div>

            {tutelle.news.length > 0 && (
              <div className="glass-card rounded-[40px] p-8 border-white/5 shadow-2xl">
                <h3 className="text-sm font-black uppercase tracking-widest text-slate-300 mb-6">Actualités</h3>
                <div className="space-y-5">
                  {tutelle.news.map((news) => (
                    <Link key={news.id} href={`/news/${news.slug}`} className="block group">
                      <p className="text-xs text-slate-500 mb-2">{formatDate(news.createdAt)}</p>
                      <p className="font-bold text-sm text-slate-300 group-hover:text-indigo-300 transition-colors">{news.title}</p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
