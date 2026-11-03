/** The Text tool, the categorised toolbox, curve operations and the Design-side nesting panel. */
export const toolsEn = {
  'tb.cat.design': 'Design', 'tb.cat.type': 'Typography', 'tb.cat.vector': 'Vector', 'tb.cat.layout': 'Layout', 'tb.cat.draw': 'Draw',

  'tt.tool': 'Text tool', 'tt.text': 'Text', 'tt.font': 'Font', 'tt.size': 'Text size', 'tt.height': 'Reference height (mm)',
  'tt.refGlyph': 'Reference letter', 'tt.align': 'Alignment', 'tt.lineGap': 'Line spacing (mm)',
  'tt.hint': 'Click the page to place the text, or click text curves to edit them. Type in the panel on the right.',
  'tt.panelHint': 'Type the text, choose the font and the height of the reference letter. The preview on the page is the real size.',
  'tt.editingHint': 'Editing text curves. “Update curves” replaces them in the same place.',
  'tt.newLine': 'Enter: new line · Ctrl+Enter: convert',
  'tt.method.exact': 'Exact outlines from the font file',
  'tt.method.traced': 'This font is traced from the screen (approximate). Use a .ttf or .otf file for exact outlines.',
  'tt.stat.size': 'Size', 'tt.stat.ref': 'Measured “{glyph}”', 'tt.stat.lines': 'Lines',
  'tt.stage.traced': 'No live preview for traced fonts. Convert to see the curves.',
  'tt.stage.loading': 'Shaping text…', 'tt.stage.empty': 'Type text in the panel on the right.',
  'tt.err.missing': 'This font has no letters for: {chars}',
  'tt.advanced': 'Advanced', 'tt.tracking': 'Letter spacing (mm)', 'tt.trackingTip': 'Extra space between letters. Letters with stacked parts stay together.',
  'tt.join': 'Join overlapping parts of letters', 'tt.joinHint': 'On: clean outlines ready to cut. Off: keeps the font’s own contours; they are joined when sent to nesting.',
  'tt.joinTraced': 'Traced fonts are always joined.',
  'tt.openWindow': 'Open the step-by-step text window',
  'tt.convert': 'Convert to curves', 'tt.converting': 'Converting…', 'tt.update': 'Update curves', 'tt.cancelEdit': 'Cancel editing',
  'tt.converted': 'Text converted: {pieces} pieces, {holes} holes.', 'tt.updated': 'Text curves updated: {pieces} pieces, {holes} holes.',
  'tt.output': 'Output', 'tt.exportSvg': 'Export SVG', 'tt.addToNesting': 'Add to nesting', 'tt.editText': 'Edit text',

  'design.tool.move': 'Move', 'design.hint.move': 'Drag to move the selection. Click an object to select it first.',
  'design.shape.text': 'Text',
  'design.cmd.selectCurves': 'Select all curves', 'design.cmd.join': 'Join curves', 'design.cmd.separate': 'Separate pieces', 'design.cmd.clean': 'Clean curves',
  'design.cmd.arrange': 'Arrange in rows', 'design.cmd.alignPanel': 'Align and distribute', 'design.cmd.rows': 'Same-height rows for nesting', 'design.cmd.nestPanel': 'Nesting settings',
  'design.joined.name': 'Joined curves', 'design.join.none': 'Select closed curves to join.', 'design.join.done': 'Curves joined into clean outlines.',
  'design.join.hint': 'Join welds overlapping shapes into one outline. Separate splits it into pieces, keeping each piece’s holes.',
  'design.separate.done': 'Separated into {n} pieces.', 'design.separate.none': 'Nothing to separate: each object is already one piece.',
  'design.clean.done': 'Cleaned: {dupes} duplicates and {tiny} tiny bits removed, {points} extra points dropped.', 'design.clean.none': 'Nothing to clean.',

  'dn.hint': 'Foam sheet, gaps and arrangement. “Send & nest” puts the page on the nesting sheet.',
  'dn.modeNote': 'Arrangement is set to “{mode}”. Choosing one here switches to automatic.',
  'dn.nest': 'Nest now', 'dn.sendNest': 'Send & nest', 'dn.openWindow': 'Open the full nesting window', 'dn.close': 'Close',

  'text.err.missing': 'This font has no letters for: {chars}',
  'text.convertedExact': '{n} outlines taken from the font file.',

  'job.create': 'Create', 'job.convert': 'Convert', 'job.arrange': 'Arrange', 'job.nest': 'Nest', 'job.validate': 'Validate', 'job.export': 'Export',
  'job.next.create': 'Type Khmer text', 'job.next.convert': 'Add to nesting', 'job.next.arrange': 'Sheet & nesting', 'job.next.nest': 'Nest the pieces',
  'job.next.nest.stale': 'Nest again', 'job.next.validate': 'Check the cutting path', 'job.next.export': 'Export the toolpath'
};

export const toolsKm: Record<keyof typeof toolsEn, string> = {
  'tb.cat.design': 'រចនា', 'tb.cat.type': 'អក្សរ', 'tb.cat.vector': 'ខ្សែកោង', 'tb.cat.layout': 'រៀបចំ', 'tb.cat.draw': 'គូរ',

  'tt.tool': 'ឧបករណ៍អក្សរ', 'tt.text': 'អក្សរ', 'tt.font': 'ពុម្ពអក្សរ', 'tt.size': 'ទំហំអក្សរ', 'tt.height': 'កម្ពស់យោង (mm)',
  'tt.refGlyph': 'តួអក្សរយោង', 'tt.align': 'តម្រឹម', 'tt.lineGap': 'គម្លាតបន្ទាត់ (mm)',
  'tt.hint': 'ចុចលើទំព័រដើម្បីដាក់អក្សរ ឬចុចលើខ្សែកោងអក្សរដើម្បីកែ។ វាយអក្សរនៅផ្ទាំងខាងស្ដាំ។',
  'tt.panelHint': 'វាយអក្សរ ជ្រើសពុម្ពអក្សរ និងកម្ពស់តួអក្សរយោង។ រូបមើលជាមុនលើទំព័រ គឺទំហំពិត។',
  'tt.editingHint': 'កំពុងកែខ្សែកោងអក្សរ។ «ធ្វើបច្ចុប្បន្នភាពខ្សែកោង» នឹងជំនួសវានៅកន្លែងដដែល។',
  'tt.newLine': 'Enter៖ បន្ទាត់ថ្មី · Ctrl+Enter៖ បំលែង',
  'tt.method.exact': 'ខ្សែរូបត្រឹមត្រូវពីឯកសារពុម្ពអក្សរ',
  'tt.method.traced': 'ពុម្ពអក្សរនេះត្រូវតាមខ្សែពីអេក្រង់ (ប្រហាក់ប្រហែល)។ ប្រើឯកសារ .ttf ឬ .otf ដើម្បីបានខ្សែរូបត្រឹមត្រូវ។',
  'tt.stat.size': 'ទំហំ', 'tt.stat.ref': '«{glyph}» វាស់បាន', 'tt.stat.lines': 'បន្ទាត់',
  'tt.stage.traced': 'ពុម្ពអក្សរតាមខ្សែ មិនមានរូបមើលផ្ទាល់ទេ។ សូមបំលែងដើម្បីមើលខ្សែកោង។',
  'tt.stage.loading': 'កំពុងរៀបអក្សរ…', 'tt.stage.empty': 'វាយអក្សរនៅផ្ទាំងខាងស្ដាំ។',
  'tt.err.missing': 'ពុម្ពអក្សរនេះគ្មានតួអក្សរ៖ {chars}',
  'tt.advanced': 'កម្រិតខ្ពស់', 'tt.tracking': 'គម្លាតតួអក្សរ (mm)', 'tt.trackingTip': 'ចន្លោះបន្ថែមរវាងតួអក្សរ។ តួអក្សរដែលមានជើង ឬស្រៈ នៅជាប់គ្នាដដែល។',
  'tt.join': 'ភ្ជាប់ផ្នែកអក្សរដែលជាន់គ្នា', 'tt.joinHint': 'បើក៖ ខ្សែរូបស្អាតរួចរាល់សម្រាប់កាត់។ បិទ៖ រក្សាខ្សែរូបដើមរបស់ពុម្ពអក្សរ ហើយភ្ជាប់ពេលបញ្ជូនទៅរៀបស្នោ។',
  'tt.joinTraced': 'ពុម្ពអក្សរតាមខ្សែ តែងតែភ្ជាប់រួច។',
  'tt.openWindow': 'បើកផ្ទាំងអក្សរតាមជំហាន',
  'tt.convert': 'បំលែងទៅជាខ្សែកោង', 'tt.converting': 'កំពុងបំលែង…', 'tt.update': 'ធ្វើបច្ចុប្បន្នភាពខ្សែកោង', 'tt.cancelEdit': 'បោះបង់ការកែ',
  'tt.converted': 'បានបំលែងអក្សរ៖ {pieces} ដុំ, {holes} រន្ធ។', 'tt.updated': 'បានធ្វើបច្ចុប្បន្នភាពខ្សែកោងអក្សរ៖ {pieces} ដុំ, {holes} រន្ធ។',
  'tt.output': 'លទ្ធផល', 'tt.exportSvg': 'នាំចេញ SVG', 'tt.addToNesting': 'បញ្ចូលទៅរៀបស្នោ', 'tt.editText': 'កែអក្សរ',

  'design.tool.move': 'ផ្លាស់ទី', 'design.hint.move': 'អូសដើម្បីផ្លាស់ទីវត្ថុដែលបានជ្រើស។ ចុចលើវត្ថុដើម្បីជ្រើសវាជាមុន។',
  'design.shape.text': 'អក្សរ',
  'design.cmd.selectCurves': 'ជ្រើសខ្សែកោងទាំងអស់', 'design.cmd.join': 'ភ្ជាប់ខ្សែកោង', 'design.cmd.separate': 'បំបែកជាដុំ', 'design.cmd.clean': 'សម្អាតខ្សែកោង',
  'design.cmd.arrange': 'រៀបជាជួរ', 'design.cmd.alignPanel': 'តម្រឹម និងចែកចន្លោះ', 'design.cmd.rows': 'ជួរកម្ពស់ស្មើសម្រាប់រៀបស្នោ', 'design.cmd.nestPanel': 'ការកំណត់រៀបស្នោ',
  'design.joined.name': 'ខ្សែកោងបានភ្ជាប់', 'design.join.none': 'សូមជ្រើសខ្សែកោងបិទជិតដើម្បីភ្ជាប់។', 'design.join.done': 'បានភ្ជាប់ខ្សែកោងជាខ្សែរូបស្អាត។',
  'design.join.hint': 'ភ្ជាប់៖ រលាយរូបដែលជាន់គ្នាជាខ្សែរូបតែមួយ។ បំបែក៖ ញែកជាដុំៗ ដោយរក្សារន្ធរបស់ដុំនីមួយៗ។',
  'design.separate.done': 'បានបំបែកជា {n} ដុំ។', 'design.separate.none': 'គ្មានអ្វីត្រូវបំបែកទេ៖ វត្ថុនីមួយៗជាដុំតែមួយស្រាប់។',
  'design.clean.done': 'បានសម្អាត៖ លុបស្ទួន {dupes} និងដុំតូចៗ {tiny}, ដកចំណុចលើស {points}។', 'design.clean.none': 'គ្មានអ្វីត្រូវសម្អាតទេ។',

  'dn.hint': 'សន្លឹកស្នោ គម្លាត និងរបៀបរៀប។ «បញ្ជូន និងរៀប» ដាក់ទំព័រលើសន្លឹករៀបស្នោ។',
  'dn.modeNote': 'របៀបរៀបកំពុងជា «{mode}»។ ជ្រើសនៅទីនេះនឹងប្ដូរទៅរៀបស្វ័យប្រវត្តិ។',
  'dn.nest': 'រៀបឥឡូវ', 'dn.sendNest': 'បញ្ជូន និងរៀប', 'dn.openWindow': 'បើកផ្ទាំងរៀបស្នោពេញ', 'dn.close': 'បិទ',

  'text.err.missing': 'ពុម្ពអក្សរនេះគ្មានតួអក្សរ៖ {chars}',
  'text.convertedExact': 'បានយកខ្សែរូប {n} ពីឯកសារពុម្ពអក្សរ។',

  'job.create': 'បង្កើត', 'job.convert': 'បំលែង', 'job.arrange': 'រៀបចំ', 'job.nest': 'រៀបស្នោ', 'job.validate': 'ពិនិត្យ', 'job.export': 'នាំចេញ',
  'job.next.create': 'វាយអក្សរខ្មែរ', 'job.next.convert': 'បញ្ចូលទៅរៀបស្នោ', 'job.next.arrange': 'សន្លឹក និងការរៀប', 'job.next.nest': 'រៀបដុំស្នោ',
  'job.next.nest.stale': 'រៀបម្ដងទៀត', 'job.next.validate': 'ពិនិត្យផ្លូវកាត់', 'job.next.export': 'នាំចេញផ្លូវកាត់'
};
