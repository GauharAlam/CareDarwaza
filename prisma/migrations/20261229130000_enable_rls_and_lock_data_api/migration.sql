-- CareDarwaza accesses PostgreSQL server-side via Prisma (postgres role).
-- Lock down all exposed public tables via RLS (default deny) and revoke Data API grants
-- so clients cannot bypass /api/* rate limits or read doctors.hpr_id_public via publishable keys.
ALTER TABLE public."facilities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."blood_centres" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."blood_stock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."doctors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."map_grid_cells" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."facilities" FROM anon, authenticated;
REVOKE ALL ON TABLE public."blood_centres" FROM anon, authenticated;
REVOKE ALL ON TABLE public."blood_stock" FROM anon, authenticated;
REVOKE ALL ON TABLE public."doctors" FROM anon, authenticated;
REVOKE ALL ON TABLE public."map_grid_cells" FROM anon, authenticated;

-- Lock execute permissions on internal trigger helpers
REVOKE ALL ON FUNCTION public.sync_point_geom_from_lat_lng() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_grid_cell_geom() FROM PUBLIC, anon, authenticated;
