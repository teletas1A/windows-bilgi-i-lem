'use strict'

// --- Standart MIB'ler (RFC 1213 / RFC 3805 Printer MIB / Host Resources MIB) ---
// Brother ag yazicilari bu tablolari varsayilan olarak doldurur, parola gerekmez.
const STD = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  sysLocation: '1.3.6.1.2.1.1.6.0',
  hrDeviceDescr: '1.3.6.1.2.1.25.3.2.1.3.1',
  prtSerialNumber: '1.3.6.1.2.1.43.5.1.1.17.1',
  // prtMarkerLifeCount: cihazin omur boyu bastigi toplam sayfa
  prtMarkerLifeCount: '1.3.6.1.2.1.43.10.2.1.4.1.1',
  prtConsoleDisplay: '1.3.6.1.2.1.43.16.5.1.2.1.1',
  hrPrinterStatus: '1.3.6.1.2.1.25.3.5.1.1.1',
  hrPrinterDetectedErrorState: '1.3.6.1.2.1.25.3.5.1.2.1'
}

// Sarf malzeme tablosu (prtMarkerSuppliesTable) - subtree olarak yurunur
const SUPPLIES = {
  base: '1.3.6.1.2.1.43.11.1.1',
  type: '1.3.6.1.2.1.43.11.1.1.5',
  description: '1.3.6.1.2.1.43.11.1.1.6',
  maxCapacity: '1.3.6.1.2.1.43.11.1.1.8',
  level: '1.3.6.1.2.1.43.11.1.1.9'
}

// prtMarkerSuppliesType degerleri (RFC 3805)
const SUPPLY_TYPE = {
  1: 'other',
  2: 'unknown',
  3: 'toner',
  4: 'wasteToner',
  5: 'ink',
  6: 'inkCartridge',
  7: 'inkRibbon',
  8: 'wasteInk',
  9: 'opc', // drum / dram unitesi
  10: 'developer',
  11: 'fuserOil',
  12: 'solidWax',
  13: 'ribbonWax',
  14: 'wasteWax',
  15: 'fuser',
  16: 'coronaWire',
  17: 'fuserOilWick',
  18: 'cleanerUnit',
  19: 'fuserCleaningPad',
  20: 'transferUnit'
}

// --- Brother ozel MIB (enterprise 2435) ---
// Bu dallar Brother'in kendi bakim bilgisi bloklarini tasir.
// Sayac bloklari HEX kodlanmis TLV yapisidir; lib/brother-blob.js cozumler.
const BROTHER = {
  model: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.1.0',
  serial: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.2.0',
  statusText: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.7.0',
  counters: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.8.0',
  nextCare: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.11.0',
  replaceCounts: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.12.0',
  firmware: '1.3.6.1.4.1.2435.2.4.3.2435.5.13.3.0'
}

// Tesihis icin yurunecek agaclar
const WALK_TREES = [
  { name: 'Printer MIB (43)', oid: '1.3.6.1.2.1.43' },
  { name: 'Host Resources yazici (25.3.5)', oid: '1.3.6.1.2.1.25.3.5' },
  { name: 'Brother ozel MIB (2435)', oid: '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5' }
]

module.exports = { STD, SUPPLIES, SUPPLY_TYPE, BROTHER, WALK_TREES }
