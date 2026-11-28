import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { LineChart } from "../components/LineChart";
import * as dates from "../dates";
import { space } from "../ui";

afterEach(() => jest.restoreAllMocks());

test.each([
  {
    name: "a longer first date leaves too little room for the centred middle date",
    labels: ["Dec 31, 2025", "Jan 1", "Jan 3"],
    width: 300,
    shown: ["Dec 31, 2025", "Jan 3"],
  },
  {
    name: "only the last date remains when the endpoints would overlap",
    labels: ["12 нояб. 2025 г.", "12 нояб. 2025 г.", "13 нояб. 2025 г."],
    width: 256,
    shown: ["13 нояб. 2025 г."],
  },
])("$name", async ({ labels, width, shown }) => {
  jest.spyOn(dates, "formatDate").mockImplementation((at) => labels[Number(at)]);
  await render(
    <LineChart
      color="green"
      xs={[0, 2]}
      series={[{ values: [100, 120] }]}
      format={(n) => `${n} sets`}
      steps={[1, 2, 5, 10, 20, 50]}
    />,
  );
  const plot = screen.root!.queryAll((v) => !!v.props.onLayout)[0];
  await act(async () => fireEvent(plot, "layout", { nativeEvent: { layout: { width } } }));
  const rendered = screen
    .root!.queryAll((n) => n.type === "RNSVGTSpan")
    .map((t) => t.props.content as string)
    .filter((t) => labels.includes(t));
  expect(rendered).toEqual(shown);
});

test("legend entries wrap with a row gap and labels shrink within each entry", async () => {
  await render(
    <LineChart
      color="green"
      xs={[0, 1]}
      series={[
        { label: "Best of the day", values: [100, 120] },
        { label: "Day's average", values: [110, 130] },
      ]}
      format={String}
      steps={[1, 2, 5, 10, 20, 50]}
    />,
  );
  for (const text of ["Best of the day", "Day's average"]) {
    const label = screen.getByText(text);
    expect(label).toHaveStyle({ flexShrink: 1 });
    const entry = label.parent!;
    expect(entry).toHaveStyle({ maxWidth: "100%" });
    expect(entry.parent!).toHaveStyle({ flexWrap: "wrap", rowGap: space.sm });
  }
});
