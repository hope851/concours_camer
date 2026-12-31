"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { compareTwoStrings } from "string-similarity";
import { GetCurrentUser } from "@/app/action/user";
import prisma from "@/lib/prisma";
import { getScrapingDatabase } from "@/lib/mongodb";

export type ImportKind = "ees" | "tutelles" | "admissions" | "actualites";
export type ImportRecord = { id: string; data: Record<string, unknown> };

const collectionEnv: Record<ImportKind, string> = {
  ees: "MONGODB_COLLECTION_EES",
  tutelles: "MONGODB_COLLECTION_TUTELLES",
  admissions: "MONGODB_COLLECTION_ADMISSIONS",
  actualites: "MONGODB_COLLECTION_ACTUALITES",
};

const defaults: Record<ImportKind, string> = {
  ees: "ees_programmes",
  tutelles: "tutelles",
  admissions: "sessions_admission,sessionsAdmission,admissions,concours",
  actualites: "actualites_minesup,actualites_uy1",
};

async function assertAdmin() {
  const user = await GetCurrentUser();
  if (!user || user.role !== "ADMIN") {
    throw new Error("Accès réservé aux administrateurs.");
  }
  return user;
}

function collectionNames(kind: ImportKind) {
  return (process.env[collectionEnv[kind]] || defaults[kind])
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function flattenEesDocument(document: Record<string, unknown>) {
  const formData = asRecord(document.formData);
  const relations = asRecord(document.relationsToResolve);
  return {
    ...document,
    ...formData,
    nomEes: formData.nomEes ?? formData.nom_ees ?? document.nomEes,
    domaine: formData.domaine ?? document.domaine,
    eesType: formData.eesType ?? formData.ees_type ?? document.eesType,
    siteEes: formData.siteEes ?? formData.site_ees ?? document.siteEes,
    eesBio: formData.eesBio ?? formData.ees_bio ?? document.eesBio,
    nomTutelle: relations.tutelleNameCandidate ?? formData.nomTutelle ?? document.nomTutelle,
    nomVille: relations.villeNameCandidate ?? formData.nomVille ?? document.nomVille,
    nomPays: relations.paysNameCandidate ?? formData.nomPays ?? document.nomPays,
    reviewStatus: document.reviewStatus,
    missingRequiredFields: document.missingRequiredFields,
    warnings: document.warnings,
  };
}

function admissionCandidates(source: unknown, nomEes: string): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[] = [];
  const visit = (value: unknown, depth = 0) => {
    if (depth > 6) return;
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, depth + 1));
      return;
    }
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    const hasOpening = item.dateOuverture || item.dateDebut || item.date_ouverture;
    const hasDeadline = item.limiteDepot || item.dateLimite || item.dateLimiteDepot || item.deadline;
    const name = item.nomConcours || item.concours || item.titre || item.title;
    if (name && (hasOpening || hasDeadline)) {
      candidates.push({ ...item, nomConcours: name, nomEes: item.nomEes || item.ees || nomEes });
    }
    for (const [key, child] of Object.entries(item)) {
      if (/programme|admission|session|concours/i.test(key)) visit(child, depth + 1);
    }
  };
  visit(source);
  return candidates;
}

export async function loadScrapedRecords(kind: ImportKind): Promise<ImportRecord[]> {
  await assertAdmin();
  if (!Object.hasOwn(collectionEnv, kind)) throw new Error("Type de données invalide.");

  const database = await getScrapingDatabase();
  const names = collectionNames(kind);
  const docsByCollection = await Promise.all(names.map(async (name) => {
    const docs = await database.collection(name).find({}).limit(200).toArray();
    return { name, docs };
  }));

  const records: ImportRecord[] = [];
  for (const { name, docs } of docsByCollection) {
    for (const doc of docs) {
      const { _id, ...rawData } = doc;
      let data: Record<string, unknown> = JSON.parse(JSON.stringify(rawData)) as Record<string, unknown>;
      if (kind === "ees") data = flattenEesDocument(data);
      if (kind === "actualites") {
        data.sourceName = data.sourceName || (name.includes("minesup") ? "MINESUP" : name.includes("uy1") ? "Université de Yaoundé I" : name);
        data.content = data.content || (data.excerpt === "Pas de résumé disponible" ? "" : data.excerpt) || "";
      }
      records.push({ id: `${name}:${String(_id)}`, data: { ...data, __collection: name } });
    }
  }

  if (kind === "admissions") {
    const eesCollection = process.env[collectionEnv.ees] || defaults.ees;
    const sourceDocs = await database.collection(eesCollection).find({}).limit(200).toArray();
    for (const doc of sourceDocs) {
      const flattened = flattenEesDocument(doc as Record<string, unknown>);
      const nomEes = stringValue(flattened.nomEes);
      const sessions = admissionCandidates(flattened, nomEes);
      sessions.forEach((data, index) => records.push({
        id: `${eesCollection}:${String(doc._id)}:admission:${index}`,
        data: { ...data, __collection: eesCollection },
      }));
    }
  }

  return records;
}

export async function getScrapedCounts(): Promise<Record<ImportKind, number>> {
  await assertAdmin();
  const database = await getScrapingDatabase();
  const kinds = Object.keys(collectionEnv) as ImportKind[];
  const entries = await Promise.all(
    kinds.map(async (kind) => {
      try {
        const counts = await Promise.all(collectionNames(kind).map((name) => database.collection(name).countDocuments()));
        const count = counts.reduce((total, value) => total + value, 0);
        return [kind, count] as const;
      } catch {
        return [kind, 0] as const;
      }
    }),
  );
  return Object.fromEntries(entries) as Record<ImportKind, number>;
}

export type ImportRelationOption = { id: string; label: string };
export type ImportRelations = {
  pays: ImportRelationOption[];
  tutelles: ImportRelationOption[];
  villes: ImportRelationOption[];
  ees: ImportRelationOption[];
};

export async function getImportRelations(): Promise<ImportRelations> {
  await assertAdmin();
  const [pays, tutelles, villes, ees] = await Promise.all([
    prisma.pays.findMany({ orderBy: { nomPays: "asc" } }),
    prisma.tutelleInstitutionelle.findMany({ orderBy: { nomTutelle: "asc" } }),
    prisma.ville.findMany({
      include: { pays: true },
      orderBy: { nomVille: "asc" },
    }),
    prisma.ees.findMany({ orderBy: { nomEes: "asc" } }),
  ]);

  return {
    pays: pays.map((item) => ({ id: item.id, label: item.nomPays })),
    tutelles: tutelles.map((item) => ({ id: item.id, label: item.nomTutelle })),
    villes: villes.map((item) => ({ id: item.id, label: `${item.nomVille} — ${item.pays.nomPays}` })),
    ees: ees.map((item) => ({ id: item.id, label: item.nomEes })),
  };
}

function text(data: Record<string, unknown>, key: string, ...aliases: string[]): string {
  for (const name of [key, ...aliases]) {
    const value = data[name];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
  }
  return "";
}

function optional(value: string) {
  return value || null;
}

function parseDate(value: string, label: string, required = false): Date | null {
  if (!value) {
    if (required) throw new Error(`Le champ « ${label} » est obligatoire.`);
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`La date « ${label} » est invalide.`);
  }
  return parsed;
}

function asBool(value: string) {
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "oui" || normalized === "on";
}

async function resolvePaysId(nomPays: string) {
  const byId = await prisma.pays.findUnique({ where: { id: nomPays.trim() } });
  if (byId) return byId.id;
  const name = nomPays.trim() || "Cameroun";
  const existing = await prisma.pays.findFirst({
    where: { nomPays: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing.id;

  const created = await prisma.pays.create({
    data: {
      id: randomUUID(),
      nomPays: name,
      region: name.toLowerCase() === "cameroun" ? "Afrique Centrale" : "À préciser",
    },
  });
  return created.id;
}

async function resolveVilleId(nomVille: string, paysId: string) {
  const byId = await prisma.ville.findUnique({ where: { id: nomVille.trim() } });
  if (byId) {
    if (byId.paysId !== paysId) throw new Error("La ville sélectionnée n’appartient pas au pays de la tutelle.");
    return byId.id;
  }
  const cityName = nomVille.trim();
  if (!cityName) throw new Error("La ville est obligatoire.");

  const existing = await prisma.ville.findFirst({
    where: { nomVille: { equals: cityName, mode: "insensitive" }, paysId },
  });
  if (existing) return existing.id;

  const created = await prisma.ville.create({
    data: { id: randomUUID(), nomVille: cityName, paysId },
  });
  return created.id;
}

async function findTutelleByName(nomTutelle: string) {
  const byId = await prisma.tutelleInstitutionelle.findUnique({ where: { id: nomTutelle.trim() } });
  if (byId) return byId;
  const exact = await prisma.tutelleInstitutionelle.findFirst({
    where: { nomTutelle: { equals: nomTutelle, mode: "insensitive" } },
  });
  if (exact) return exact;

  const all = await prisma.tutelleInstitutionelle.findMany({
    select: { id: true, nomTutelle: true, paysId: true },
  });
  let best: (typeof all)[number] | null = null;
  let score = 0;
  for (const item of all) {
    const next = compareTwoStrings(item.nomTutelle.toLowerCase(), nomTutelle.toLowerCase());
    if (next > score) {
      score = next;
      best = item;
    }
  }
  if (best && score >= 0.72) {
    return prisma.tutelleInstitutionelle.findUniqueOrThrow({ where: { id: best.id } });
  }
  return null;
}

async function findEesByName(nomEes: string) {
  const byId = await prisma.ees.findUnique({ where: { id: nomEes.trim() } });
  if (byId) return byId;
  const exact = await prisma.ees.findFirst({
    where: { nomEes: { equals: nomEes, mode: "insensitive" } },
  });
  if (exact) return exact;

  const all = await prisma.ees.findMany({ select: { id: true, nomEes: true } });
  let best: (typeof all)[number] | null = null;
  let score = 0;
  for (const item of all) {
    const next = compareTwoStrings(item.nomEes.toLowerCase(), nomEes.toLowerCase());
    if (next > score) {
      score = next;
      best = item;
    }
  }
  if (best && score >= 0.72) {
    return prisma.ees.findUniqueOrThrow({ where: { id: best.id } });
  }
  return null;
}

function revalidateImportPaths() {
  revalidatePath("/");
  revalidatePath("/concours");
  revalidatePath("/news");
  revalidatePath("/explore");
  revalidatePath("/tutelles");
  revalidatePath("/profile/admin");
  revalidatePath("/profile/admin/import");
}

export async function approveScrapedRecord(kind: ImportKind, data: Record<string, unknown>) {
  await assertAdmin();

  try {
    if (!Object.hasOwn(collectionEnv, kind)) throw new Error("Type de données invalide.");

    if (kind === "tutelles") {
      const nomTutelle = text(data, "nomTutelle", "name", "nom", "ministere");
      const nomPays = text(data, "nomPays", "pays", "country") || "Cameroun";
      if (!nomTutelle) throw new Error("Le nom de la tutelle est obligatoire.");

      const paysId = await resolvePaysId(nomPays);
      const existing = await findTutelleByName(nomTutelle);
      const fields = {
        nomTutelle,
        nomTutelleTech: optional(text(data, "nomTutelleTech", "sigle", "acronyme")),
        tutelleBio: optional(text(data, "tutelleBio", "description", "bio")),
        siteTutelle: optional(text(data, "siteTutelle", "siteWeb", "website")),
        logoTutelle: optional(text(data, "logoTutelle", "logo", "image")),
        paysId,
      };

      if (existing) {
        await prisma.tutelleInstitutionelle.update({ where: { id: existing.id }, data: fields });
      } else {
        await prisma.tutelleInstitutionelle.create({ data: { id: randomUUID(), ...fields } });
      }
    } else if (kind === "ees") {
      const nomEes = text(data, "nomEes", "name", "nom", "etablissement");
      const nomTutelle = text(data, "nomTutelle", "tutelle", "ministere");
      const nomVille = text(data, "nomVille", "ville", "city");
      if (!nomEes || !nomTutelle || !nomVille) {
        throw new Error("Renseignez le nom, la tutelle et la ville de l’établissement.");
      }

      const tutelle = await findTutelleByName(nomTutelle);
      if (!tutelle) {
        throw new Error(
          `La tutelle « ${nomTutelle} » n’existe pas encore. Validez d’abord les tutelles, puis réessayez.`,
        );
      }

      const villeId = await resolveVilleId(nomVille, tutelle.paysId);
      const fields = {
        nomEes,
        domaine: text(data, "domaine", "domain", "secteur") || "Enseignement supérieur",
        eesType: text(data, "eesType", "type", "categorie") || "Public",
        eesBio: optional(text(data, "eesBio", "description", "bio")),
        siteEes: optional(text(data, "siteEes", "siteWeb", "website")),
        logoEes: optional(text(data, "logoEes", "logo", "image")),
        tutelleId: tutelle.id,
        villeId,
      };

      const existing = await findEesByName(nomEes);
      if (existing) {
        await prisma.ees.update({ where: { id: existing.id }, data: fields });
      } else {
        await prisma.ees.create({ data: { id: randomUUID(), ...fields } });
      }
    } else if (kind === "admissions") {
      const nomConcours = text(data, "nomConcours", "name", "titre", "concours");
      const nomEes = text(data, "nomEes", "ees", "etablissement", "school");
      if (!nomConcours || !nomEes) {
        throw new Error("Renseignez le concours et son établissement.");
      }

      const ees = await findEesByName(nomEes);
      if (!ees) {
        throw new Error(
          `L’établissement « ${nomEes} » n’existe pas encore. Validez d’abord les EES, puis réessayez.`,
        );
      }

      const dateOuverture = parseDate(
        text(data, "dateOuverture", "dateDebut", "date_ouverture"),
        "date d’ouverture",
        true,
      )!;
      const limiteDepot = parseDate(
        text(data, "limiteDepot", "dateLimite", "dateLimiteDepot", "deadline"),
        "date limite",
        true,
      )!;

      const fields = {
        nomConcours,
        eesId: ees.id,
        etat: asBool(text(data, "etat", "actif")),
        concoursBio: optional(text(data, "concoursBio", "description", "bio")),
        dateOuverture,
        limiteDepot,
        dateExamEcrit: parseDate(
          text(data, "dateExamEcrit", "dateEcrit", "examenEcrit"),
          "examen écrit",
        ),
        dateExamOral: parseDate(
          text(data, "dateExamOral", "dateOral", "examenOral"),
          "examen oral",
        ),
        diplomeRequis: text(data, "diplomeRequis", "diplome", "niveauRequis") || "À préciser",
        adressExam: optional(text(data, "adressExam", "adresseExamen", "lieuExamen")),
      };

      const existing = await prisma.sessionAdmission.findFirst({
        where: { nomConcours, eesId: ees.id },
      });
      if (existing) {
        await prisma.sessionAdmission.update({ where: { id: existing.id }, data: fields });
      } else {
        await prisma.sessionAdmission.create({ data: { id: randomUUID(), ...fields } });
      }
    } else {
      const title = text(data, "title", "titre", "nom", "headline");
      const content = text(data, "content", "contenu", "body", "description", "excerpt", "resume");
      if (!title || !content) {
        throw new Error("Le titre et le contenu de l’actualité sont obligatoires.");
      }

      const sourceUrl = text(data, "sourceUrl", "url", "lien", "link");
      const hash = createHash("sha256")
        .update(sourceUrl || title.toLocaleLowerCase("fr"))
        .digest("hex");
      const slugBase =
        title
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 80) || "actualite";

      const existing = await prisma.news.findUnique({ where: { contenthash: hash } });
      const slug = existing?.slug || `${slugBase}-${hash.slice(0, 8)}`;
      const excerpt = text(data, "excerpt", "resume", "description") || content.slice(0, 240);

      const fields = {
        title,
        content,
        excerpt,
        category: text(data, "category", "categorie", "type") || "Actualité",
        image: optional(text(data, "image", "imageUrl", "photo")),
        isUrgent: asBool(text(data, "isUrgent", "urgent")),
        sourceName: optional(text(data, "sourceName", "source", "media")),
        sourceUrl: optional(sourceUrl),
        slug,
        contenthash: hash,
      };

      if (existing) {
        await prisma.news.update({ where: { id: existing.id }, data: fields });
      } else {
        await prisma.news.create({ data: { id: randomUUID(), ...fields } });
      }
    }

    revalidateImportPaths();
    return { success: true as const };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Import impossible." };
  }
}
