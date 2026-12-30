import { describe, expect, it } from "vitest";
import { canActivateTracking, canAddDevice, DEVICE_LIMIT, devices, plannedFeatures, DEMO_PAIRING_CODE } from "@/lib/family-demo";
describe("Limites e transparência do protótipo", () => {
  it("reserva exatamente dois aparelhos, sem permitir um terceiro", () => { expect(DEVICE_LIMIT).toBe(2); expect(devices).toHaveLength(2); expect(canAddDevice(2)).toBe(false); expect(canAddDevice(1)).toBe(true); });
  it("mantém o Galaxy J6+ com Android 10 como aparelho de teste", () => { expect(devices[0].name).toBe("Galaxy J6+"); expect(devices[0].system).toBe("Android 10"); expect(devices[0].subtitle).toBe("Dispositivo de teste"); });
  it("não inventa identificação para o segundo aparelho", () => { expect(devices[1].subtitle).toBe("Ainda não identificado"); });
  it("mantém ambos aguardando vínculo e sem telemetria", () => { for (const d of devices) { expect(d.status).toBe("Aguardando vínculo"); expect(d.location).toBeNull(); expect(d.battery).toBeNull(); expect(d.connected).toBe(false); } });
  it("exige consentimento e vínculo para qualquer futura ativação", () => { expect(canActivateTracking(false, true)).toBe(false); expect(canActivateTracking(true, false)).toBe(false); expect(canActivateTracking(false, false)).toBe(false); expect(canActivateTracking(true, true)).toBe(true); });
  it("mantém todos os sete recursos solicitados planejados", () => { expect(plannedFeatures.map(f => f.id)).toEqual(["gps", "history", "fences", "battery", "screen", "apps", "notifications", "offline-map", "media"]); expect(plannedFeatures.map(f => f.status)).toEqual(["Implementado", "Implementado", "Planejado", "Implementado", "Planejado", "Planejado", "Parcial", "Implementado", "Em validação física"]); });
  it("usa apenas um código explicitamente fictício", () => { expect(DEMO_PAIRING_CODE).toBe("DEMO-0000"); });
});