"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Spinner from "./ui/Spinner";

export default function Redirect({ to }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return <Spinner />;
}
