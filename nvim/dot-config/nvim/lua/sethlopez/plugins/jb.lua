-- https://github.com/nickkadutskyi/jb.nvim
return {
    "nickkadutskyi/jb.nvim",
    lazy = false,
    priority = 1000,
    config = function()
        -- A few editor groups keep jb's #191A1C background even when transparent,
        -- which shows as stripes on the black terminal background.
        vim.api.nvim_create_autocmd("ColorScheme", {
            desc = "Clear leftover backgrounds from transparent jb",
            group = vim.api.nvim_create_augroup("sethlopez-jb", { clear = true }),
            pattern = "jb",
            callback = function()
                for _, name in ipairs({ "General_Text_DefaultText", "YAML_Text", "ConventionalCommit_Subject" }) do
                    local hl = vim.api.nvim_get_hl(0, { name = name, link = false })
                    hl.bg = nil
                    vim.api.nvim_set_hl(0, name, hl)
                end
            end,
        })
        require("jb").setup({ transparent = true })
        vim.cmd.colorscheme("jb")
    end,
}
