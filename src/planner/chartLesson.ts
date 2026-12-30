import type { Day, Visual, WeeklyNotes } from './validation';

type Chart = NonNullable<Visual['chart']>;

function graphName(chart: Chart) {
  if (chart.type === 'Pie') return 'pie chart';
  if (chart.type === 'Line') return 'line graph';
  return chart.series.length === 2 ? 'double bar graph' : 'bar graph';
}

// Build the activities from exactly the same observations as the illustration.
export function chartLesson(day: Day, chart: Chart) {
  const { rows, series, title, type } = chart;
  const [first, second] = rows;
  const last = rows[rows.length - 1];
  const pie = type === 'Pie';
  const grouped = series.length === 2;
  const graph = graphName(chart);
  const total = rows.reduce((sum, r) => sum + r.values[0], 0);
  const entry = (r: typeof first) =>
    r.name + ' — ' + r.values.map((v, i) => series[i] + ' ' + v).join(', ');
  const read = pie
    ? 'Read each sector as part of the whole circle. The counts add up to ' + total + '.'
    : grouped
      ? 'Keep the same two colours throughout. Label the first bar in each pair Monday and the second Tuesday in a key.'
      : type === 'Line'
        ? 'Space the days equally from left to right. Read each value in millimetres on the vertical axis.'
        : 'Label each category below its bar. Read the number of books on the vertical axis, starting from zero.';
  const model = pie
    ? 'Divide ' +
      first.values[0] +
      ' by ' +
      total +
      ' and multiply by 360°. Draw a diameter for the resulting half turn.'
    : grouped
      ? 'Draw neighbouring bars of height ' +
        first.values.join(' and ') +
        '. Leave a wider gap before the next pair. Ask a learner to decode both values using the key.'
      : type === 'Line'
        ? 'Mark the point for ' +
          first.name +
          ' at ' +
          first.values[0] +
          ' mm. Plot ' +
          second.name +
          ' at ' +
          second.values[0] +
          ' mm. Join them with a ruler.'
        : 'Trace from ' +
          first.values[0] +
          ' on the scale across to the first category. Draw a bar from zero up to that height. Mark its value.';
  const check = pie
    ? 'Check that the angles sum to 360°.'
    : grouped
      ? 'Switch the day labels in the key. Ask which conclusions would now change. Restore the key before continuing.'
      : type === 'Line'
        ? 'Trace each change from left to right. A downward segment means a smaller reading than on the previous day.'
        : 'Cover the value labels. Have a partner read the heights from the scale and compare with the table.';
  day.focus = title + ' · ' + graph;
  day.starter = [
    'Predict from the data\nShow the first two records with the graph covered.\n' +
      entry(first) +
      '\n' +
      entry(second),
    'Think and pair\nCompare the first two values in the ' +
      series[0] +
      ' column. Which is larger, and by how much? Have learners show their comparison using counters or marks.',
    'Expected response\n' +
      (first.values[0] > second.values[0] ? first.name : second.name) +
      ' is larger by ' +
      Math.abs(first.values[0] - second.values[0]) +
      '. Ask how a ' +
      graph +
      ' could make that comparison easier to see.',
  ].join('\n\n');
  day.teaching = [
    'Read the records\nDisplay “' +
      title +
      '”. Ask what was counted or measured. One learner reads the category names while a partner reads the matching numbers. ' +
      read,
    'Model the first entry\n' + entry(first) + '. ' + model,
    'Plot together\nInvite a learner to plot ' +
      second.name +
      '. Ask the class to check against the record. ' +
      entry(second) +
      '. Complete the remaining entries in pairs.',
    'Test the representation\n' +
      check +
      ' Compare with the supplied graph and repair one difference. Ask why the correction matters.',
    'Solve the worked problem\nRead the question in the worked example aloud with the answer covered. Ask pairs to mark the values they used, calculate and justify the result. Reveal the reasoning and check each step.',
    'Individual check\nHide the table. Ask each learner to recover the last record from the graph. Look for “' +
      entry(last) +
      '”. Award one mark for the label, one for accurate values and one for a clear explanation.',
  ].join('\n\n');
  day.plenary = [
    'Review\nAsk a learner to point to ' +
      first.name +
      ' and explain how to read it. Another learner checks the value against the table. ' +
      entry(first) +
      '.',
    'Exit ticket\nComplete the Try it task above without looking at the solution. Collect the calculation or labelled drawing and use one error to plan the next starter.',
    'Homework\nRebuild the ' +
      graph +
      ' from the table. Write one question about ' +
      second.name +
      ' and one about ' +
      last.name +
      '. Include the answers on the back.',
  ].join('\n\n');
  day.board =
    title +
    '\n\n' +
    [['Category', ...series], ...rows.map((r) => [r.name, ...r.values])]
      .map((r) => r.join(' | '))
      .join('\n') +
    '\n\n' +
    read +
    '\n' +
    check;
  day.support =
    'Provide a partially drawn ' +
    graph +
    ' showing ' +
    first.name +
    '. Help learners add ' +
    second.name +
    ' using ' +
    second.values.join(' and ') +
    '.';
  day.core =
    'Recreate “' +
    title +
    '” from the table. Answer the worked question and mark the values used on the graph.';
  day.extension =
    'Change the count for ' +
    last.name +
    ' in the first column by adding two. Redraw the affected parts and explain which comparisons change.';
}

export function chartOverview(notes: WeeklyNotes) {
  const charts = notes.days.flatMap((d) => (d.visual?.chart ? [d.visual.chart] : []));
  if (!charts.length) return;
  const names = [...new Set(charts.map(graphName))].join(', ');
  notes.focus = [...new Set(notes.days.map((d) => d.focus))].join('\n');
  notes.topic = 'Representing and interpreting data · ' + names;
  notes.materials =
    'Sample data tables, squared paper, pencils, rulers, counters and two coloured pencils.' +
    (charts.some((c) => c.type === 'Pie')
      ? ' Provide a compass and protractor for sector angles.'
      : '');
  notes.keywords = names + ', category, frequency, title, key, scale, comparison';
  notes.objectives = [
    notes.objective,
    'Represent the supplied records with accurate labels and a consistent scale or proportional sectors.',
    'Read a value back from the graph and use it to justify a comparison.',
  ].join('\n');
  notes.performance =
    'Each learner plots the sample data, recovers the last record independently and explains the calculation in the worked example. Check labels, values and reasoning separately.';
}
