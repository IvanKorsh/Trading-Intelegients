with open('design-prototypes/r2/src/App.tsx', 'r', encoding='utf-8', newline='') as f:
    text = f.read()

old_state = """  const [selectedIdeaId, setSelectedIdeaId] = useState<string>('idea-eth-02'); // ETHUSDT has active open executions"""

new_state = """  const [selectedIdeaId, setSelectedIdeaId] = useState<string>('idea-eth-02'); // ETHUSDT has active open executions
  const [experimentVariant, setExperimentVariant] = useState<'A' | 'B' | 'C'>('B');"""

old_return_top = """  return (
    <div className="min-h-screen midnight-background text-[#F1F5F9] flex flex-row relative overflow-x-hidden selection:bg-[#3278F6]/30">
      {/* Left Sidebar */}
      <Sidebar currentTab={currentTab} onSelectTab={setCurrentTab} />

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
        />"""

new_return_top = """  return (
    <div className={`min-h-screen ${experimentVariant === 'A' ? 'theme-variant-a' : experimentVariant === 'B' ? 'theme-variant-b' : 'theme-variant-c'} text-[#F1F5F9] flex flex-row relative overflow-x-hidden selection:bg-[#3278F6]/30`}>
      {/* Left Sidebar */}
      <Sidebar currentTab={currentTab} onSelectTab={setCurrentTab} />

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          variant={experimentVariant}
          onVariantChange={setExperimentVariant}
        />"""

old_editor_tag = """          {currentTab === 'editor' && (
            <TradeEditor
              key={selectedIdeaId || 'new'}
              initialIdea={selectedIdeaId ? selectedIdea : null}
              onSave={handleSaveIdea}
              onCancel={() => setCurrentTab('journal')}
              onOpenScreenshot={handleOpenScreenshot}
              onTriggerQuickClose={handleTriggerQuickClose}
            />
          )}"""

new_editor_tag = """          {currentTab === 'editor' && (
            <TradeEditor
              key={selectedIdeaId || 'new'}
              initialIdea={selectedIdeaId ? selectedIdea : null}
              onSave={handleSaveIdea}
              onCancel={() => setCurrentTab('journal')}
              onOpenScreenshot={handleOpenScreenshot}
              onTriggerQuickClose={handleTriggerQuickClose}
              variant={experimentVariant}
              onVariantChange={setExperimentVariant}
            />
          )}"""

text = text.replace(old_state.replace('\n', '\r\n'), new_state.replace('\n', '\r\n'))
text = text.replace(old_return_top.replace('\n', '\r\n'), new_return_top.replace('\n', '\r\n'))
text = text.replace(old_editor_tag.replace('\n', '\r\n'), new_editor_tag.replace('\n', '\r\n'))

with open('design-prototypes/r2/src/App.tsx', 'w', encoding='utf-8', newline='') as f:
    f.write(text)

print('App.tsx updated successfully!')
