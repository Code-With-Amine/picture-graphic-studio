"use client";

import { Studio } from "@/components/studio/Studio";
import { PersonalOrder, type Templates } from "./PersonalOrder";

/** The vector studio with the personalised-print order panel underneath it. */
export function CreateWorkspace({ templates }: { templates: Templates }) {
  return <Studio after={(graphic) => <PersonalOrder graphic={graphic} templates={templates} />} />;
}
