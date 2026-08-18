import type { VehicleRecord } from '../../db/database';
import type { StaffingMode } from '../../domain/pricing/staffing';

interface ItineraryCapacityPanelProps {
  vehicles: VehicleRecord[];
  selectedVehicleId: string;
  capacityText: string;
  staffingMode: StaffingMode;
  reservedSeats: 1 | 2;
  maxSellableText: string;
  maxSellable: number;
  benchmarkPax: number;
  benchmarkOptions: number[];
  capacityError: string | null;
  maxSellableError: string | null;
  onVehicleChange(id: string): void;
  onCapacityChange(value: string): void;
  onStaffingModeChange(mode: StaffingMode): void;
  onMaxSellableChange(value: string): void;
  onBenchmarkChange(pax: number): void;
}

export function ItineraryCapacityPanel(props: ItineraryCapacityPanelProps) {
  const relationAvailable = !props.capacityError && !props.maxSellableError;

  return (
    <section className="card form-section itinerary-panel" aria-labelledby="itinerary-title">
      <div className="section-heading itinerary-heading">
        <div>
          <h2 id="itinerary-title">行程与人数</h2>
          <p>车型决定安全容量，系统默认预留司机与导游座位。</p>
        </div>
        <div className="segmented staffing-mode-switch" aria-label="随车人员配置">
          <button
            type="button"
            aria-pressed={props.staffingMode === 'driverGuide'}
            onClick={() => props.onStaffingModeChange('driverGuide')}
          >
            司机＋导游
          </button>
          <button
            type="button"
            aria-pressed={props.staffingMode === 'driverOnly'}
            onClick={() => props.onStaffingModeChange('driverOnly')}
          >
            仅司机
          </button>
        </div>
      </div>
      <div className="itinerary-control-grid">
        <label className="itinerary-field is-vehicle">
          选择车型
          <select aria-label="选择车型" value={props.selectedVehicleId} onChange={(event) => props.onVehicleChange(event.target.value)}>
            <option value="">手动输入</option>
            {props.vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name}</option>)}
          </select>
        </label>
        <label className="itinerary-field is-capacity">
          车型核载人数
          <span className="input-with-unit">
            <input aria-label="车型核载人数" inputMode="numeric" value={props.capacityText} onChange={(event) => props.onCapacityChange(event.target.value)} />
            <span>人</span>
          </span>
          {props.capacityError && <span className="field-error" role="alert">{props.capacityError}</span>}
        </label>
        <label className="itinerary-field is-sellable">
          <span className="field-label-row"><span>最大可售人数</span><span className="field-limit">上限 {props.maxSellable}</span></span>
          <span className="input-with-unit">
            <input aria-label="最大可售人数" inputMode="numeric" value={props.maxSellableText} onChange={(event) => props.onMaxSellableChange(event.target.value)} />
            <span>人</span>
          </span>
          {props.maxSellableError && <span className="field-error" role="alert">{props.maxSellableError}</span>}
        </label>
        <label className="itinerary-field is-benchmark">
          定价基准人数
          <select aria-label="定价基准人数" value={props.benchmarkPax} onChange={(event) => props.onBenchmarkChange(Number(event.target.value))}>
            {props.benchmarkOptions.map((pax) => <option key={pax} value={pax}>{pax}人</option>)}
          </select>
        </label>
      </div>
      <div className="capacity-relation" aria-live="polite">
        {relationAvailable ? (
          <>
            <strong>{props.capacityText} 核载</strong>
            <span aria-hidden="true">−</span>
            <strong>{props.reservedSeats} 预留座位</strong>
            <span aria-hidden="true">=</span>
            <strong>{props.maxSellableText} 最大可售</strong>
          </>
        ) : <span>容量关系暂不可用</span>}
      </div>
    </section>
  );
}
