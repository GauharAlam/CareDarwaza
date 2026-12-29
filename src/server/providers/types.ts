import type {
  BloodQuery,
  BloodStockItem,
  DataSource,
  DoctorItem,
  DoctorsQuery,
  FallbackReason,
} from "@/lib/validators";

export interface ProviderContext {
  signal: AbortSignal;
  requestId: string;
}

export interface ProviderResult<T> {
  data: T;
  source: DataSource;
  degraded: boolean;
  fallbackReason?: FallbackReason;
  total?: number;
}

export interface BloodStockProvider {
  readonly name: "eraktkosh" | "postgres" | "demo";
  fetchBloodStock(
    query: BloodQuery,
    ctx: ProviderContext,
  ): Promise<ProviderResult<BloodStockItem[]>>;
}

export interface DoctorVerificationProvider {
  readonly name: "nmc" | "abdm_hpr" | "postgres" | "demo";
  searchDoctors(
    query: DoctorsQuery,
    ctx: ProviderContext,
  ): Promise<ProviderResult<DoctorItem[]>>;
  verifyRegistration(
    regNo: string,
    council: string | undefined,
    ctx: ProviderContext,
  ): Promise<ProviderResult<DoctorItem | null>>;
}
