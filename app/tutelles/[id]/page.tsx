import prisma from "@/lib/prisma";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, MapPin, ExternalLink, Sparkles, Landmark, ArrowLeft, Users } from "lucide-react";
import Navbar from "@/components/Navbar";
import FollowTutelleButton from "@/components/FollowTutelleButton";
import TutelleEstablishments from "@/components/TutelleEstablishments";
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
  const establishments = tutelle.ees.map((ees) => ({
    id: ees.id,
    nomEes: ees.nomEes,
    eesType: ees.eesType,
    domaine: ees.domaine,
    villeName: ees.ville?.nomVille || "",
    programmeCount: ees._count.programme,
    admissionCount: ees._count.sessionAdmission,
  }));
  const programmeCount = establishments.reduce((total, item) => total + item.programmeCount, 0);
  const admissionCount = establishments.reduce((total, item) => total + item.admissionCount, 0);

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
          <Link
            href="/tutelles"
            className="inline-flex items-center gap-2 text-slate-400 hover:text-white text-xs font-black uppercase tracking-widest mb-8 transition"
          >
            <ArrowLeft size={14} />
            Toutes les tutelles
          </Link>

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

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 max-w-3xl mt-10">
            <div className="glass-card rounded-3xl p-5 border-white/5">
              <Building2 className="w-5 h-5 text-indigo-400 mb-3" />
              <p className="text-2xl font-black">{tutelle._count.ees}</p>
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-500 mt-1">Établissements</p>
            </div>
            <div className="glass-card rounded-3xl p-5 border-white/5">
              <Users className="w-5 h-5 text-blue-400 mb-3" />
              <p className="text-2xl font-black">{programmeCount}</p>
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-500 mt-1">Filières</p>
            </div>
            <div className="glass-card rounded-3xl p-5 border-white/5 col-span-2 md:col-span-1">
              <Sparkles className="w-5 h-5 text-amber-400 mb-3" />
              <p className="text-2xl font-black">{admissionCount}</p>
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-500 mt-1">Concours</p>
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

            <TutelleEstablishments establishments={establishments} />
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
