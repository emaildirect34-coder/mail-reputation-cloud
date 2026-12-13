CREATE INDEX mta_profiles_server_idx ON public.mta_profiles(server_id);
ALTER POLICY mta_profiles_admin ON public.mta_profiles USING ((select public.has_role((select auth.uid()),'superadmin'))) WITH CHECK ((select public.has_role((select auth.uid()),'superadmin')));
ALTER POLICY server_operations_admin ON public.server_operations USING ((select public.has_role((select auth.uid()),'superadmin')));