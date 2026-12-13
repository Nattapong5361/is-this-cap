export const MIN_REQUIRED_ALARMS = 6;

export const ALARM_ITEMS = Object.freeze([
  Object.freeze({
    id: 'alarm-0655',
    time: '06:55',
    label: 'ตื่นรอบแรก (หลอกตัวเอง)',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0700',
    time: '07:00',
    label: 'อีก 5 นาที',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0705',
    time: '07:05',
    label: 'ขอต่อเวลาอีกนิด',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0710',
    time: '07:10',
    label: 'รอบนี้ลุกจริง',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0715',
    time: '07:15',
    label: 'ไม่ลุกคือ F',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0720',
    time: '07:20',
    label: 'อาจารย์เช็กชื่อแล้ว!',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0725',
    time: '07:25',
    label: 'สายแล้วโว้ย!',
    defaultEnabled: false
  }),
  Object.freeze({
    id: 'alarm-0730',
    time: '07:30',
    label: 'วิ่งแบบไม่ล้างหน้า',
    defaultEnabled: false
  })
]);

export function createStage3State() {
  return {
    alarms: ALARM_ITEMS.map((item) => ({
      ...item,
      enabled: Boolean(item.defaultEnabled)
    })),
    completed: false,
    feedback: null,
    isError: false
  };
}

export function toggleAlarm(state, alarmId) {
  if (!state || state.completed) {
    return state;
  }
  const hasMatch = state.alarms.some((alarm) => alarm.id === alarmId);
  if (!hasMatch) {
    return state;
  }

  return {
    ...state,
    alarms: state.alarms.map((alarm) =>
      alarm.id === alarmId ? { ...alarm, enabled: !alarm.enabled } : alarm
    )
  };
}

export function evaluateStage3Verify(state) {
  const enabledCount = (state?.alarms ?? []).filter((alarm) => alarm.enabled).length;

  if (enabledCount >= MIN_REQUIRED_ALARMS) {
    return {
      passed: true,
      cap: false,
      enabledCount,
      message: 'สภาพนี้แหละมนุษย์แท้ 100%! ตั้งปลุก 6+ อันเพื่อเลื่อนทิ้งทุกอัน!'
    };
  }

  if (enabledCount === 0) {
    return {
      passed: false,
      cap: true,
      enabledCount,
      message: 'CAP! 🧢 ไม่ตั้งปลุกสักอันเลยเหรอ? กะจะไม่เข้าเรียนเลยใช่ไหม!'
    };
  }

  if (enabledCount === 1) {
    return {
      passed: false,
      cap: true,
      enabledCount,
      message:
        'CAP! 🧢 ตั้งปลุกแค่อันเดียว?! มีแต่ AI เท่านั้นแหละที่ตื่นตั้งแต่นาฬิกาอันแรก! มนุษย์แท้ต้องตั้งเผื่อไว้!'
    };
  }

  return {
    passed: false,
    cap: true,
    enabledCount,
    message: `CAP! 🧢 แค่ ${enabledCount} อันยังน้อยไป! ชีวิตนักศึกษาต้องตั้งอย่างน้อย 6 อันขึ้นไป!`
  };
}

export function evaluateStage3Decoy() {
  return {
    passed: false,
    cap: true,
    message: 'CAP! 🧢 ตื่นตั้งแต่ปลุกแรก?! ขี้โม้! มีแต่บอทเท่านั้นแหละที่ทำได้!'
  };
}
