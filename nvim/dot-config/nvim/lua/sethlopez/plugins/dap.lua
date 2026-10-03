-- https://github.com/mfussenegger/nvim-dap
return {
    "mfussenegger/nvim-dap",
    dependencies = {
        -- https://github.com/igorlfs/nvim-dap-view
        { "igorlfs/nvim-dap-view", version = "1.*", opts = { auto_toggle = true } },
    },
    keys = {
        {
            "<leader>db",
            function()
                require("dap").toggle_breakpoint()
            end,
            desc = "Toggle Breakpoint",
        },
        {
            "<leader>dB",
            function()
                local condition = vim.fn.input("Condition: ")
                if condition ~= "" then
                    require("dap").set_breakpoint(condition)
                end
            end,
            desc = "Conditional Breakpoint",
        },
        {
            "<leader>dc",
            function()
                require("dap").continue()
            end,
            desc = "Start or Continue",
        },
        {
            "<leader>di",
            function()
                require("dap").step_into()
            end,
            desc = "Step Into",
        },
        {
            "<leader>do",
            function()
                require("dap").step_over()
            end,
            desc = "Step Over",
        },
        {
            "<leader>dO",
            function()
                require("dap").step_out()
            end,
            desc = "Step Out",
        },
        {
            "<leader>dr",
            function()
                require("dap").run_last()
            end,
            desc = "Run Last",
        },
        {
            "<leader>dt",
            function()
                require("dap").terminate()
            end,
            desc = "Terminate",
        },
        {
            "<leader>dv",
            function()
                require("dap-view").toggle()
            end,
            desc = "Toggle Debug View",
        },
    },
    config = function()
        local dap = require("dap")

        -- nvim-dap's signs use SignColumn, and jb defines no Dap highlights.
        local function highlights()
            vim.api.nvim_set_hl(0, "DapBreakpoint", { link = "DiagnosticError", default = true })
            vim.api.nvim_set_hl(0, "DapLogPoint", { link = "DiagnosticInfo", default = true })
            vim.api.nvim_set_hl(0, "DapStopped", { link = "DiagnosticWarn", default = true })
            vim.api.nvim_set_hl(0, "DapStoppedLine", { link = "Visual", default = true })
        end
        highlights()
        vim.api.nvim_create_autocmd("ColorScheme", {
            desc = "Restore debugger highlights",
            group = vim.api.nvim_create_augroup("sethlopez-dap", { clear = true }),
            callback = highlights,
        })
        for name, sign in pairs({
            DapBreakpoint = { text = "●", texthl = "DapBreakpoint" },
            DapBreakpointCondition = { text = "◆", texthl = "DapBreakpoint" },
            DapBreakpointRejected = { text = "○", texthl = "DapBreakpoint" },
            DapLogPoint = { text = "◇", texthl = "DapLogPoint" },
            DapStopped = { text = "→", texthl = "DapStopped", linehl = "DapStoppedLine" },
        }) do
            vim.fn.sign_define(name, sign)
        end

        -- Xcode ships lldb-dap; it debugs Rust and Zig.
        dap.adapters["lldb-dap"] = function(callback)
            local out = vim.system({ "xcrun", "-f", "lldb-dap" }, { text = true }):wait()
            assert(out.code == 0, "xcrun could not find lldb-dap")
            callback({ type = "executable", command = vim.trim(out.stdout), name = "lldb-dap" })
        end

        local function executable(default)
            local path = vim.fn.input("Executable: ", default, "file")
            return path ~= "" and path or dap.ABORT
        end

        dap.configurations.rust = {
            {
                name = "Launch",
                type = "lldb-dap",
                request = "launch",
                -- Default to the crate's binary in target/debug.
                program = function()
                    local out = vim.system(
                        { "cargo", "metadata", "--format-version", "1", "--no-deps" },
                        { text = true }
                    )
                        :wait()
                    if out.code ~= 0 then
                        return executable(vim.fn.getcwd() .. "/")
                    end
                    local meta = vim.json.decode(out.stdout)
                    local bins = {}
                    for _, pkg in ipairs(meta.packages) do
                        for _, target in ipairs(pkg.targets) do
                            if vim.tbl_contains(target.kind, "bin") then
                                table.insert(bins, target.name)
                            end
                        end
                    end
                    return executable(meta.target_directory .. "/debug/" .. (#bins == 1 and bins[1] or ""))
                end,
                cwd = "${workspaceFolder}",
                stopOnEntry = false,
                args = {},
                -- Load rustc's LLDB formatters, as rust-lldb does.
                initCommands = function()
                    local sysroot =
                        vim.trim(vim.system({ "rustc", "--print", "sysroot" }, { text = true }):wait().stdout or "")
                    local etc = sysroot .. "/lib/rustlib/etc"
                    local commands = { ("command script import '%s/lldb_lookup.py'"):format(etc) }
                    if vim.uv.fs_stat(etc .. "/lldb_commands") then
                        table.insert(commands, ("command source '%s/lldb_commands'"):format(etc))
                    end
                    return commands
                end,
            },
        }
        dap.configurations.zig = {
            {
                name = "Launch",
                type = "lldb-dap",
                request = "launch",
                program = function()
                    return executable(vim.fn.getcwd() .. "/zig-out/bin/")
                end,
                cwd = "${workspaceFolder}",
                stopOnEntry = false,
                args = {},
            },
        }
    end,
}
