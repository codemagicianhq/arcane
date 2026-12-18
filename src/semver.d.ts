declare module "semver" {
  const semver: {
    valid(version: string): string | null;
    validRange(range: string): string | null;
    satisfies(version: string, range: string): boolean;
    gt(a: string, b: string): boolean;
    major(version: string): number;
    maxSatisfying(versions: string[], range: string): string | null;
  };
  export default semver;
}
