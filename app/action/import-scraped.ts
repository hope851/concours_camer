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
  ees: "ees",
  tutelles: "tutelles",
  admissions: "sessionsAdmission",
  actualites: "actualites",
};

async function assertAdmin() {
  const user = await GetCurrentUser();
  if (!user || user.role !== "ADMIN") {
    throw new Error("Accès réservé aux administrateurs.");
  }
  return user;
}

function collectionName(kind: ImportKind) {
  return process.env[collectionEnv[kind]] || defaults[kind];
}

export async function loadScrapedRecords(kind: ImportKind): Promise<ImportRecord[]> {
  await assertAdmin();
  if (!(kind in collectionEnv)) throw new Error("Type de données invalide.");

  const database = await getScrapingDatabase();
  const docs = await database.collection(collectionName(kind)).find({}).limit(200).toArray();

  return docs.map((doc) => {
    const { _id, ...data } = doc;
    return {
      id: String(_id),
      data: JSON.parse(JSON.stringify(data)) as Record<string, unknown>,
    };
  });
}

export async function getScrapedCounts(): Promise<Record<ImportKind, number>> {
  await assertAdmin();
  const database = await getScrapingDatabase();
  const kinds = Object.keys(collectionEnv) as ImportKind[];
  const entries = await Promise.all(
    kinds.map(async (kind) => {
      try {
        const count = await database.collection(collectionName(kind)).countDocuments();
        return [kind, count] as const;
      } catch {
        return [kind, 0] as const;
      }
    }),
  );
  return Object.fromEntries(entries) as Record<ImportKind, number>;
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
    if (!(kind in collectionEnv)) throw new Error("Type de données invalide.");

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
