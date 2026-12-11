'use strict'
// Testler icin sahte Brother yazicisi: gercek bir SNMP ajani olarak dinler ve
// OID'leri gercek cihazdaki yapiyla ayni yerlerde sunar.
const snmp = require('net-snmp')
const RO = snmp.MaxAccess['read-only']
const T = snmp.ObjectType

function start (port = 1161, state = {}) {
  const s = Object.assign({
    sysDescr: 'Brother NC-8300w, Firmware Ver.1.52',
    sysName: 'BRN3C2AF4AABBCC',
    location: 'Muhasebe',
    model: 'Brother HL-L2375DW series',
    serial: 'U63878K1N123456',
    pages: 12500,
    console: 'Hazir',
    errorState: Buffer.from([0x00, 0x00]),
    tonerLevel: 64,
    tonerMax: 100,
    drumLevel: 9000,
    drumMax: 12000,
    counters: '1104000030d46f040000002a0000000000'
  }, state)

  const agent = snmp.createAgent({ port, disableAuthorization: true }, () => {})
  const mib = agent.getMib()

  // Gercek skalerler (hepsi cihazda .0 ile biter)
  const scalar = (name, oid, type, value) => {
    mib.registerProvider({ name, type: snmp.MibProviderType.Scalar, oid, scalarType: type, maxAccess: RO })
    mib.setScalarValue(name, value)
  }
  scalar('sysDescr', '1.3.6.1.2.1.1.1', T.OctetString, s.sysDescr)
  scalar('sysName', '1.3.6.1.2.1.1.5', T.OctetString, s.sysName)
  scalar('sysLocation', '1.3.6.1.2.1.1.6', T.OctetString, s.location)
  scalar('brModel', '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.1', T.OctetString, s.model)
  scalar('brSerial', '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.2', T.OctetString, s.serial)
  scalar('brStatus', '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.7', T.OctetString, s.console)
  scalar('brCounters', '1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.8', T.OctetString, Buffer.from(s.counters, 'hex'))

  const table = (name, oid, cols, index, rows) => {
    mib.registerProvider({
      name,
      type: snmp.MibProviderType.Table,
      oid,
      tableColumns: cols.map((c) => ({ number: c[0], name: c[1], type: c[2], maxAccess: RO })),
      tableIndex: index.map((n) => ({ columnName: n }))
    })
    rows.forEach((r) => mib.addTableRow(name, r))
  }

  // hrDeviceTable -> hrDeviceDescr .3.1
  table('hrDeviceEntry', '1.3.6.1.2.1.25.3.2.1',
    [[1, 'devIndex', T.Integer], [3, 'devDescr', T.OctetString]], ['devIndex'],
    [[1, s.model]])

  // hrPrinterTable -> hrPrinterDetectedErrorState .2.1
  table('hrPrinterEntry', '1.3.6.1.2.1.25.3.5.1',
    [[1, 'prnIndex', T.Integer], [2, 'prnErrState', T.OctetString]], ['prnIndex'],
    [[1, s.errorState]])

  // prtGeneralTable -> prtGeneralSerialNumber .17.1
  table('prtGeneralEntry', '1.3.6.1.2.1.43.5.1.1',
    [[1, 'genIndex', T.Integer], [17, 'genSerial', T.OctetString]], ['genIndex'],
    [[1, s.serial]])

  // prtMarkerTable -> prtMarkerLifeCount .4.1.1
  table('prtMarkerEntry', '1.3.6.1.2.1.43.10.2.1',
    [[1, 'mkHost', T.Integer], [2, 'mkIndex', T.Integer], [4, 'mkLifeCount', T.Counter32]],
    ['mkHost', 'mkIndex'], [[1, 1, s.pages]])

  // prtConsoleDisplayBufferTable -> prtConsoleDisplayBufferText .2.1.1
  table('prtConsoleEntry', '1.3.6.1.2.1.43.16.5.1',
    [[1, 'conHost', T.Integer], [2, 'conText', T.OctetString], [3, 'conIndex', T.Integer]],
    ['conHost', 'conIndex'], [[1, s.console, 1]])

  // prtMarkerSuppliesTable -> .9.1.1 (toner) ve .9.1.2 (dram)
  table('prtMarkerSuppliesEntry', '1.3.6.1.2.1.43.11.1.1',
    [[1, 'supHost', T.Integer], [2, 'supIndex', T.Integer], [5, 'supType', T.Integer],
      [6, 'supDesc', T.OctetString], [8, 'supMax', T.Integer], [9, 'supLevel', T.Integer]],
    ['supHost', 'supIndex'],
    [[1, 1, 3, 'TN-2420 Black Toner', s.tonerMax, s.tonerLevel],
      [1, 2, 9, 'DR-2401 Drum Unit', s.drumMax, s.drumLevel]])

  return {
    agent,
    mib,
    setToner (level) { mib.setTableSingleCell('prtMarkerSuppliesEntry', 9, [1, 1], level) },
    setPages (n) { mib.setTableSingleCell('prtMarkerEntry', 4, [1, 1], n) },
    setCounters (hex) { mib.setScalarValue('brCounters', Buffer.from(hex, 'hex')) },
    close () { try { agent.close() } catch (e) {} }
  }
}

module.exports = { start }
