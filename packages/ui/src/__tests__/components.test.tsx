import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AttendanceTimeline,
  Badge,
  Button,
  DataTable,
  DeviceStatusCard,
  EmptyState,
  ErrorState,
  FilterBar,
  GlassCard,
  GlassMetricCard,
  GlassPanel,
  GlassSidebar,
  LoadingState,
  SearchInput,
  StatusIndicator,
} from '../index';

describe('@timeos/ui', () => {
  it('renders GlassCard, GlassPanel, and GlassMetricCard', () => {
    const html = renderToStaticMarkup(
      <GlassPanel title="Fleet" description="Biometric status">
        <GlassCard elevated padding="lg">
          <GlassMetricCard label="Active Staff" value={null} hint="Connects in Phase 2" />
        </GlassCard>
      </GlassPanel>,
    );
    expect(html).toContain('Fleet');
    expect(html).toContain('Active Staff');
    expect(html).toContain('—');
  });

  it('renders Button variants and loading state', () => {
    const html = renderToStaticMarkup(
      <Button isLoading variant="primary">
        Save
      </Button>,
    );
    expect(html).toContain('Save');
    expect(html).toContain('disabled');
  });

  it('renders StatusIndicator, Badge, and DeviceStatusCard', () => {
    const html = renderToStaticMarkup(
      <div>
        <Badge variant="emerald">ADMS PUSH</Badge>
        <StatusIndicator status="online" />
        <DeviceStatusCard
          name="HQ Entrance"
          serialNumber="ZK-8001"
          model="SpeedFace-V5L"
          protocol="ADMS PUSH"
          status="offline"
          branchName="Main Branch"
        />
      </div>,
    );
    expect(html).toContain('HQ Entrance');
    expect(html).toContain('ZK-8001');
    expect(html).toContain('Offline');
  });

  it('renders DataTable empty state and populated rows', () => {
    const emptyHtml = renderToStaticMarkup(
      <DataTable
        columns={[{ key: 'name', header: 'Name', render: (r: { id: string; name: string }) => r.name }]}
        data={[]}
        getRowKey={(r) => r.id}
        emptyTitle="No rows"
      />,
    );
    expect(emptyHtml).toContain('No rows');

    const populatedHtml = renderToStaticMarkup(
      <DataTable
        columns={[{ key: 'name', header: 'Name', render: (r: { id: string; name: string }) => r.name }]}
        data={[{ id: '1', name: 'Terminal A' }]}
        getRowKey={(r) => r.id}
      />,
    );
    expect(populatedHtml).toContain('Terminal A');
  });

  it('renders AttendanceTimeline, FilterBar, EmptyState, LoadingState, and ErrorState', () => {
    const onSearchChange = vi.fn();
    const html = renderToStaticMarkup(
      <div>
        <FilterBar
          searchValue=""
          onSearchChange={onSearchChange}
          hasActiveFilters
          onResetFilters={vi.fn()}
        />
        <SearchInput value="test" onChange={onSearchChange} />
        <AttendanceTimeline events={[]} emptyTitle="Awaiting punches" />
        <EmptyState title="Empty" description="Nothing yet" />
        <LoadingState variant="cards" />
        <ErrorState message="Connection timed out" code="ETIMEDOUT" />
      </div>,
    );
    expect(html).toContain('Awaiting punches');
    expect(html).toContain('Connection timed out');
    expect(html).toContain('ETIMEDOUT');

    const sidebarHtml = renderToStaticMarkup(
      <GlassSidebar
        brandName="Acme Logistics"
        brandTagline="TimeOS Cloud"
        brandLogoUrl="https://cdn.example/acme-logo.png"
        sections={[]}
        activePath="/dashboard"
        onNavigate={vi.fn()}
        collapsed={false}
        onToggleCollapse={vi.fn()}
        mobileOpen={false}
        onCloseMobile={vi.fn()}
      />,
    );
    expect(sidebarHtml).toContain('https://cdn.example/acme-logo.png');
    expect(sidebarHtml).toContain('Acme Logistics logo');
  });
});
