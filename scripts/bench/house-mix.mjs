#!/usr/bin/env node
// Runner for the house count the Knowledge window's weighted average reads (docs/TEST-TOOLS.md
// "Benchmarks and long runs"). The program itself fails without generated content.
import { rebuildWorkspace, runBenchProgram } from './run.mjs';

rebuildWorkspace();
runBenchProgram('house-mix');
