declare module 'app-info-parser' {
  export interface ParsedApkInfo {
    package?: string;
    versionName?: string;
    versionCode?: string | number;
    usesPermissions?: Array<{ name?: string } | string>;
    application?: {
      label?: string | string[];
    };
    [key: string]: unknown;
  }

  export default class AppInfoParser {
    constructor(file: string | Buffer);
    parse(): Promise<ParsedApkInfo>;
  }
}
