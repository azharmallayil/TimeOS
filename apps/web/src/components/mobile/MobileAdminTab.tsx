import { useState } from 'react';
import { LocateFixed, MapPinPlus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import type {
  Branch,
  Employee,
  EmployeeAuthorizedLocationRecord,
  MobilePrivacyPolicyRecord,
  WorkLocationRecord,
} from '@timeos/shared';
import { Badge, Button, GlassPanel, Input, Label } from '@timeos/ui';
import { timeosApi } from '@/lib/api';
import { requestOnDemandPosition } from './mobile-helpers';

export interface MobileAdminTabProps {
  accessToken: string;
  organizationId: string;
  branches: Branch[];
  employees: Employee[];
  locations: WorkLocationRecord[];
  authorizedLocations: EmployeeAuthorizedLocationRecord[];
  privacyPolicy: MobilePrivacyPolicyRecord;
  canManageEmployees: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function MobileAdminTab({
  accessToken,
  organizationId,
  branches,
  employees,
  locations,
  authorizedLocations,
  privacyPolicy,
  canManageEmployees,
  onRefresh,
  onError,
  onNotice,
}: MobileAdminTabProps) {
  const [siteForm, setSiteForm] = useState({
    branchId: branches[0]?.id ?? '',
    name: '',
    code: '',
    latitude: '24.7136',
    longitude: '46.6753',
    geofenceRadiusMeters: '150',
    isProjectSite: false,
    projectCode: '',
    maxAccuracyMeters: '100',
    requirePhotoVerification: false,
    allowOutsideGeofence: true,
  });

  const [assignForm, setAssignForm] = useState({
    employeeId: employees[0]?.id ?? '',
    locationId: locations[0]?.id ?? '',
    isPrimary: false,
    effectiveFrom: '',
    effectiveTo: '',
  });

  const [privForm, setPrivForm] = useState({
    locationRetentionDays: String(privacyPolicy.locationRetentionDays),
    photoRetentionDays: String(privacyPolicy.photoRetentionDays),
    maxAcceptableGpsAccuracyMeters: String(privacyPolicy.maxAcceptableGpsAccuracyMeters),
    allowManualSiteSelection: privacyPolicy.allowManualSiteSelection,
    requirePhotoVerification: privacyPolicy.requirePhotoVerification,
    maskCoordinatesForNonManagers: privacyPolicy.maskCoordinatesForNonManagers,
  });

  const [saving, setSaving] = useState(false);

  const handleUseCurrentGpsForSite = async () => {
    const fix = await requestOnDemandPosition();
    if (!fix) {
      onError('Unable to acquire current GPS coordinates for work site.');
      return;
    }
    setSiteForm((prev) => ({
      ...prev,
      latitude: fix.latitude.toFixed(6),
      longitude: fix.longitude.toFixed(6),
    }));
  };

  const handleCreateSite = async (event: React.FormEvent) => {
    event.preventDefault();
    const branchId = siteForm.branchId || branches[0]?.id;
    if (!branchId) {
      onError('Select a branch before creating a geofenced work site.');
      return;
    }
    setSaving(true);
    try {
      await timeosApi.createWorkLocation(accessToken, organizationId, {
        branchId,
        name: siteForm.name.trim(),
        code: siteForm.code.trim(),
        latitude: Number(siteForm.latitude),
        longitude: Number(siteForm.longitude),
        geofenceRadiusMeters: Number(siteForm.geofenceRadiusMeters),
        isProjectSite: siteForm.isProjectSite,
        projectCode: siteForm.isProjectSite && siteForm.projectCode.trim() ? siteForm.projectCode.trim() : null,
        maxAccuracyMeters: Number(siteForm.maxAccuracyMeters),
        requirePhotoVerification: siteForm.requirePhotoVerification,
        allowOutsideGeofence: siteForm.allowOutsideGeofence,
      });
      setSiteForm((prev) => ({ ...prev, name: '', code: '', projectCode: '' }));
      onNotice('Circular geofence work site created.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to create geofence site');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignLocation = async (event: React.FormEvent) => {
    event.preventDefault();
    const employeeId = assignForm.employeeId || employees[0]?.id;
    const locationId = assignForm.locationId || locations[0]?.id;
    if (!employeeId || !locationId) return;
    setSaving(true);
    try {
      await timeosApi.assignAuthorizedLocation(accessToken, organizationId, {
        employeeId,
        locationId,
        isPrimary: assignForm.isPrimary,
        effectiveFrom: assignForm.effectiveFrom || null,
        effectiveTo: assignForm.effectiveTo || null,
      });
      onNotice('Authorized employee location updated.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to assign employee location');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await timeosApi.updateMobilePrivacyPolicy(accessToken, organizationId, {
        locationRetentionDays: Number(privForm.locationRetentionDays),
        photoRetentionDays: Number(privForm.photoRetentionDays),
        maxAcceptableGpsAccuracyMeters: Number(privForm.maxAcceptableGpsAccuracyMeters),
        allowManualSiteSelection: privForm.allowManualSiteSelection,
        requirePhotoVerification: privForm.requirePhotoVerification,
        maskCoordinatesForNonManagers: privForm.maskCoordinatesForNonManagers,
      });
      onNotice('Mobile privacy & location retention policy saved.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save privacy settings');
    } finally {
      setSaving(false);
    }
  };

  const handlePurgeRetention = async () => {
    setSaving(true);
    try {
      const res = await timeosApi.purgeExpiredLocationData(accessToken, organizationId, {});
      onNotice(
        `Retention purge complete: ${res.coordinatesRedacted} coordinate records and ${res.photosRedacted} photos redacted.`,
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Retention purge failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <GlassPanel
        className="lg:col-span-6"
        title="Configure Circular Geofence / Project Site"
        description="Define work sites or project sites with configurable radius and accuracy threshold."
      >
        <form onSubmit={handleCreateSite} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="adm-site-branch">Branch</Label>
              <select
                id="adm-site-branch"
                value={siteForm.branchId || branches[0]?.id || ''}
                onChange={(e) => setSiteForm((s) => ({ ...s, branchId: e.target.value }))}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-2.5 text-xs dark:border-white/10 dark:bg-slate-900/80"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="adm-site-code">Site Code</Label>
              <Input
                id="adm-site-code"
                value={siteForm.code}
                onChange={(e) => setSiteForm((s) => ({ ...s, code: e.target.value }))}
                placeholder="SITE-NORTH-01"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="adm-site-name">Work / Project Site Name</Label>
            <Input
              id="adm-site-name"
              value={siteForm.name}
              onChange={(e) => setSiteForm((s) => ({ ...s, name: e.target.value }))}
              placeholder="North Tower Construction Site"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="adm-site-lat">Latitude</Label>
              <Input
                id="adm-site-lat"
                type="number"
                step="any"
                value={siteForm.latitude}
                onChange={(e) => setSiteForm((s) => ({ ...s, latitude: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="adm-site-lng">Longitude</Label>
              <Input
                id="adm-site-lng"
                type="number"
                step="any"
                value={siteForm.longitude}
                onChange={(e) => setSiteForm((s) => ({ ...s, longitude: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="adm-site-radius">Radius (m)</Label>
              <Input
                id="adm-site-radius"
                type="number"
                min={10}
                max={50000}
                value={siteForm.geofenceRadiusMeters}
                onChange={(e) =>
                  setSiteForm((s) => ({ ...s, geofenceRadiusMeters: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={siteForm.isProjectSite}
                onChange={(e) => setSiteForm((s) => ({ ...s, isProjectSite: e.target.checked }))}
              />
              Project Site
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={siteForm.requirePhotoVerification}
                onChange={(e) =>
                  setSiteForm((s) => ({ ...s, requirePhotoVerification: e.target.checked }))
                }
              />
              Require Photo
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={siteForm.allowOutsideGeofence}
                onChange={(e) =>
                  setSiteForm((s) => ({ ...s, allowOutsideGeofence: e.target.checked }))
                }
              />
              Flag Outside (Allow Submit)
            </label>
          </div>

          {siteForm.isProjectSite && (
            <div className="space-y-1">
              <Label htmlFor="adm-proj-code">Project Code</Label>
              <Input
                id="adm-proj-code"
                value={siteForm.projectCode}
                onChange={(e) => setSiteForm((s) => ({ ...s, projectCode: e.target.value }))}
                placeholder="PRJ-2026-01"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void handleUseCurrentGpsForSite()}>
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              Use Current GPS
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saving || siteForm.name.trim().length < 2 || siteForm.code.trim().length < 2}
            >
              <MapPinPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Geofence Site
            </Button>
          </div>
        </form>
      </GlassPanel>

      <GlassPanel
        className="lg:col-span-6"
        title="Privacy & Location Retention Policy"
        description="Background tracking is strictly prohibited at DB & policy level; on-demand capture only."
      >
        <form onSubmit={handleSavePrivacy} className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-2">
            <Badge variant="emerald">
              Continuous Background Tracking: Prohibited (Enforced)
            </Badge>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="priv-loc-days">Location Retention (d)</Label>
              <Input
                id="priv-loc-days"
                type="number"
                min={1}
                max={3650}
                value={privForm.locationRetentionDays}
                onChange={(e) =>
                  setPrivForm((s) => ({ ...s, locationRetentionDays: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="priv-photo-days">Photo Retention (d)</Label>
              <Input
                id="priv-photo-days"
                type="number"
                min={1}
                max={3650}
                value={privForm.photoRetentionDays}
                onChange={(e) =>
                  setPrivForm((s) => ({ ...s, photoRetentionDays: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="priv-acc">Max Accuracy (m)</Label>
              <Input
                id="priv-acc"
                type="number"
                min={5}
                max={5000}
                value={privForm.maxAcceptableGpsAccuracyMeters}
                onChange={(e) =>
                  setPrivForm((s) => ({ ...s, maxAcceptableGpsAccuracyMeters: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={privForm.maskCoordinatesForNonManagers}
                onChange={(e) =>
                  setPrivForm((s) => ({ ...s, maskCoordinatesForNonManagers: e.target.checked }))
                }
              />
              Restrict raw GPS coordinates &amp; verification photos to managers/HR
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={privForm.allowManualSiteSelection}
                onChange={(e) =>
                  setPrivForm((s) => ({ ...s, allowManualSiteSelection: e.target.checked }))
                }
              />
              Allow employees to choose among authorized project sites
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={privForm.requirePhotoVerification}
                onChange={(e) =>
                  setPrivForm((s) => ({ ...s, requirePhotoVerification: e.target.checked }))
                }
              />
              Require photo verification organization-wide
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Save Privacy Policy
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void handlePurgeRetention()}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Purge Expired GPS &amp; Photos
            </Button>
          </div>
        </form>
      </GlassPanel>

      {canManageEmployees && (
        <GlassPanel
          className="lg:col-span-12"
          title={`Employee Authorized Work Locations (${authorizedLocations.length})`}
          description="Authorize multiple branches or project sites per employee for geofence clock verification."
        >
          <form onSubmit={handleAssignLocation} className="mb-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-5">
            <select
              aria-label="Select employee for location assignment"
              value={assignForm.employeeId || employees[0]?.id || ''}
              onChange={(e) => setAssignForm((s) => ({ ...s, employeeId: e.target.value }))}
              className="h-9 rounded-xl border border-slate-200/90 bg-white/80 px-2.5 dark:border-white/10 dark:bg-slate-900/80"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} · {e.firstName} {e.lastName}
                </option>
              ))}
            </select>
            <select
              aria-label="Select work or project site"
              value={assignForm.locationId || locations[0]?.id || ''}
              onChange={(e) => setAssignForm((s) => ({ ...s, locationId: e.target.value }))}
              className="h-9 rounded-xl border border-slate-200/90 bg-white/80 px-2.5 dark:border-white/10 dark:bg-slate-900/80"
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name} ({loc.code})
                </option>
              ))}
            </select>
            <Input
              type="date"
              aria-label="Effective from date"
              value={assignForm.effectiveFrom}
              onChange={(e) => setAssignForm((s) => ({ ...s, effectiveFrom: e.target.value }))}
            />
            <label className="inline-flex items-center gap-1.5 px-2">
              <input
                type="checkbox"
                checked={assignForm.isPrimary}
                onChange={(e) => setAssignForm((s) => ({ ...s, isPrimary: e.target.checked }))}
              />
              Primary site
            </label>
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={saving || employees.length === 0 || locations.length === 0}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Authorize Site
            </Button>
          </form>

          <div className="space-y-2 text-xs">
            {authorizedLocations.length === 0 ? (
              <p className="text-slate-500">
                No per-employee authorized site overrides assigned yet.
              </p>
            ) : (
              authorizedLocations.map((al) => (
                <div
                  key={al.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {al.employeeName ?? al.employeeId}
                    </span>
                    <span className="text-slate-500">→ {al.locationName ?? al.locationId}</span>
                    {al.isProjectSite && <Badge variant="teal">Project Site</Badge>}
                    {al.isPrimary && <Badge variant="emerald">Primary</Badge>}
                    {al.geofenceRadiusMeters != null && (
                      <Badge variant="outline">{al.geofenceRadiusMeters}m radius</Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void timeosApi
                        .removeAuthorizedLocation(accessToken, organizationId, al.id)
                        .then(() => onRefresh())
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))
            )}
          </div>
        </GlassPanel>
      )}
    </div>
  );
}
