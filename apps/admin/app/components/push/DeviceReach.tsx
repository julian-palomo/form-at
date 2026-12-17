// The Push page's line on how many devices a push reaches. A count that
// couldn't be read says so instead of showing 0, which would be a wrong fact.
export function DeviceReach({ count }: { count: number | null }) {
  return (
    <p data-testid="device-reach" className="text-sm text-grey">
      {count == null ? (
        "How many devices a push reaches couldn't be read just now."
      ) : (
        <>
          A push reaches <span className="font-mono text-white">{count}</span>{" "}
          {count === 1 ? "device" : "devices"} today.
        </>
      )}
    </p>
  );
}
