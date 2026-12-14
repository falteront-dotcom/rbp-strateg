import type { Metadata } from "next";
import CivilianAtlas from "./CivilianAtlas";
import { parseAtlasLocation } from "./model";

export const metadata: Metadata = {
  title: "Гражданский атлас | РБП",
  description: "Население, ВВП по ППС и площадь суши по данным Всемирного банка.",
};

export default async function AtlasPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value);
  }
  return <CivilianAtlas initial={parseAtlasLocation(params.toString())} />;
}
