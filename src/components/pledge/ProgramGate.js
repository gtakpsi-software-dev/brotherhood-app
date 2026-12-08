"use client";

import { useEffect, useState } from "react";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import FeatureOff from "@/components/points/FeatureOff";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { isFeatureOff } from "./programText";

const CHECKS = {
  any: () => true,
  manage: (a) => a.canManage,
  pledge: (a) => a.isPledge,
  brother: (a) => a.isBrother,
};

const LOCKED = {
  manage: { title: "Pledge eds only", description: "Ask a pledge ed or an admin if you need to run the pledge program." },
  pledge: { title: "Pledges only", description: "This page shows a pledge their own tasks and feedback." },
  brother: { title: "Brothers only", description: "This page lists a brother's mock interviews and scribing." },
};

function Gate({ need, children }) {
  const [state, setState] = useState({ access: null, off: false, error: "" });

  useEffect(() => {
    pledgeProgramAPI
      .access()
      .then(({ data }) => setState({ access: data.data, off: false, error: "" }))
      .catch((err) => setState({ access: null, off: isFeatureOff(err), error: errorMessage(err, "Couldn't load the pledge program.") }));
  }, []);

  if (state.off) return <FeatureOff what="Pledge program tools" />;
  if (state.error) return <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-12"><Notice tone="error">{state.error}</Notice></div>;
  if (!state.access) return <Spinner className="flex-1" />;
  if (!CHECKS[need](state.access)) {
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8">
        <EmptyState {...LOCKED[need]} action={<Button href="/" variant="outline">Go home</Button>} />
      </div>
    );
  }
  return children(state.access);
}

export default function ProgramGate({ need = "any", children }) {
  return (
    <ProtectedRoute>
      <Gate need={need}>{children}</Gate>
    </ProtectedRoute>
  );
}
